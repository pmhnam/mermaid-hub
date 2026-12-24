import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { hash, verify, argon2id } from 'argon2';
import { DataSource, IsNull, Not, QueryFailedError, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity.js';
import {
  WorkspaceMember,
  WorkspaceRole,
} from '../workspaces/entities/workspace-member.entity.js';
import {
  Workspace,
  WorkspaceKind,
} from '../workspaces/entities/workspace.entity.js';
import { AuthenticatedUser, SessionMetadata } from './auth.types.js';
import { RegisterDto } from './dto/register.dto.js';
import { AuthSession } from './entities/auth-session.entity.js';
import type { GoogleIdentity } from './google-auth.service.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  parseRefreshSessionId,
  verifyRefreshToken,
} from './session-token.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(AuthSession)
    private readonly sessions: Repository<AuthSession>,
    private readonly dataSource: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto, metadata: SessionMetadata) {
    const passwordHash = await hash(dto.password, { type: argon2id });
    try {
      const user = await this.dataSource.transaction(async (manager) => {
        const created = await manager.save(
          User,
          manager.create(User, {
            email: dto.email,
            displayName: dto.displayName.trim(),
            passwordHash,
          }),
        );
        const workspace = await manager.save(
          Workspace,
          manager.create(Workspace, {
            name: `${created.displayName}'s workspace`,
            kind: WorkspaceKind.Personal,
            ownerId: created.id,
          }),
        );
        await manager.save(
          WorkspaceMember,
          manager.create(WorkspaceMember, {
            workspaceId: workspace.id,
            userId: created.id,
            role: WorkspaceRole.Owner,
          }),
        );
        return created;
      });
      return this.issueTokens(this.toPublicUser(user), metadata);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async validateCredentials(
    email: string,
    password: string,
  ): Promise<AuthenticatedUser | null> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('lower(user.email) = lower(:email)', { email: email.trim() })
      .andWhere('user.deletedAt IS NULL')
      .getOne();
    if (!user?.passwordHash || !(await verify(user.passwordHash, password)))
      return null;
    return this.toPublicUser(user);
  }

  issueTokens(user: AuthenticatedUser, metadata: SessionMetadata) {
    return this.createSession(user, metadata);
  }

  async loginWithGoogle(identity: GoogleIdentity, metadata: SessionMetadata) {
    const user = await this.dataSource.transaction(async (manager) => {
      // Serialize first sign-ins for one Google identity across API instances.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `google:${identity.subject}`,
      ]);
      const existing = await manager.findOneBy(User, {
        googleSubject: identity.subject,
      });
      if (existing) return existing;
      const emailOwner = await manager
        .getRepository(User)
        .createQueryBuilder('user')
        .where('lower(user.email) = lower(:email)', { email: identity.email })
        .getOne();
      if (emailOwner)
        throw new ConflictException(
          'Sign in with your password for this email address.',
        );
      const created = await manager.save(
        User,
        manager.create(User, {
          email: identity.email,
          displayName: identity.displayName,
          googleSubject: identity.subject,
          passwordHash: null,
        }),
      );
      const workspace = await manager.save(
        Workspace,
        manager.create(Workspace, {
          name: `${created.displayName}'s workspace`,
          kind: WorkspaceKind.Personal,
          ownerId: created.id,
        }),
      );
      await manager.save(
        WorkspaceMember,
        manager.create(WorkspaceMember, {
          workspaceId: workspace.id,
          userId: created.id,
          role: WorkspaceRole.Owner,
        }),
      );
      return created;
    });
    return this.issueTokens(this.toPublicUser(user), metadata);
  }

  async hasGoogle(userId: string): Promise<boolean> {
    return this.users.existsBy({ id: userId, googleSubject: Not(IsNull()) });
  }

  /** Lets a signed-in user also sign in with Google. The emails may differ. */
  async linkGoogle(userId: string, identity: GoogleIdentity): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // The same lock as a first sign-in, which could otherwise claim the identity.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `google:${identity.subject}`,
      ]);
      const owner = await manager.findOne(User, {
        where: { googleSubject: identity.subject },
        withDeleted: true,
      });
      if (owner?.id === userId) return;
      if (owner)
        throw new ConflictException(
          'This Google account belongs to another account.',
        );
      const { affected } = await manager.update(
        User,
        { id: userId, googleSubject: IsNull(), deletedAt: IsNull() },
        { googleSubject: identity.subject },
      );
      if (!affected)
        throw new BadRequestException('Google cannot be connected.');
    });
  }

  async refresh(token: string | undefined, metadata: SessionMetadata) {
    const sessionId = parseRefreshSessionId(token);
    if (!token || !sessionId)
      throw new UnauthorizedException('Invalid refresh token');

    return this.dataSource.transaction(async (manager) => {
      const session = await manager
        .getRepository(AuthSession)
        .createQueryBuilder('session')
        .setLock('pessimistic_write')
        .where('session.id = :sessionId', { sessionId })
        .getOne();
      if (
        !session ||
        session.revokedAt ||
        session.expiresAt <= new Date() ||
        !(await verifyRefreshToken(session.refreshTokenHash, token))
      ) {
        throw new UnauthorizedException('Invalid refresh token');
      }
      const user = await manager.findOneBy(User, { id: session.userId });
      if (!user) throw new UnauthorizedException('Invalid refresh token');

      const next = await this.buildSession(this.toPublicUser(user), metadata);
      await manager.save(AuthSession, next.session);
      session.revokedAt = new Date();
      session.lastUsedAt = new Date();
      session.replacedBySessionId = next.session.id;
      await manager.save(AuthSession, session);
      return {
        accessToken: await this.signAccessToken(this.toPublicUser(user)),
        refreshToken: next.token,
        user: this.toPublicUser(user),
      };
    });
  }

  async logout(token: string | undefined): Promise<void> {
    const sessionId = parseRefreshSessionId(token);
    if (!sessionId) return;
    await this.sessions.update(
      { id: sessionId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async createSession(
    user: AuthenticatedUser,
    metadata: SessionMetadata,
  ) {
    const built = await this.buildSession(user, metadata);
    await this.sessions.save(built.session);
    return {
      accessToken: await this.signAccessToken(user),
      refreshToken: built.token,
      user,
    };
  }

  private async buildSession(
    user: AuthenticatedUser,
    metadata: SessionMetadata,
  ) {
    const session = this.sessions.create({
      userId: user.id,
      expiresAt: new Date(
        Date.now() +
          this.config.get<number>('REFRESH_TOKEN_TTL_DAYS', 30) * 86_400_000,
      ),
      ...metadata,
    });
    const generated = generateRefreshToken();
    session.id = generated.sessionId;
    const token = generated.token;
    session.refreshTokenHash = hashRefreshToken(token);
    return { session, token };
  }

  private signAccessToken(user: AuthenticatedUser) {
    const expiresIn = this.config.get<string>(
      'JWT_ACCESS_TTL',
      '15m',
    ) as JwtSignOptions['expiresIn'];
    return this.jwt.signAsync(
      { sub: user.id, email: user.email },
      { expiresIn },
    );
  }

  private toPublicUser(user: User): AuthenticatedUser {
    return { id: user.id, email: user.email, displayName: user.displayName };
  }
}
