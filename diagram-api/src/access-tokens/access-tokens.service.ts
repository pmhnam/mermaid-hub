import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { Repository } from 'typeorm';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CreateAccessTokenDto } from './dto/create-access-token.dto.js';
import { AccessToken } from './entities/access-token.entity.js';

const TOKEN_PATTERN = /^mhub_[A-Za-z0-9_-]{43}$/;
const DEFAULT_EXPIRY_DAYS = 90;
const DAY_MS = 86_400_000;
const LAST_USED_RESOLUTION_MS = 60_000;

export interface AccessTokenIdentity {
  tokenId: string;
  expiresAt: Date | null;
  user: AuthenticatedUser;
}

// Tokens carry 256 bits of entropy, so a fast hash is enough and keeps the
// per-request lookup indexable.
export function hashAccessToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AccessTokensService {
  constructor(
    @InjectRepository(AccessToken)
    private readonly tokens: Repository<AccessToken>,
  ) {}

  async list(userId: string) {
    const tokens = await this.tokens.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
    return tokens.map(toSummary);
  }

  async create(userId: string, dto: CreateAccessTokenDto) {
    const token = `mhub_${randomBytes(32).toString('base64url')}`;
    const days =
      dto.expiresInDays === undefined ? DEFAULT_EXPIRY_DAYS : dto.expiresInDays;
    const saved = await this.tokens.save(
      this.tokens.create({
        userId,
        name: dto.name,
        tokenHash: hashAccessToken(token),
        expiresAt: days === null ? null : new Date(Date.now() + days * DAY_MS),
        lastUsedAt: null,
      }),
    );
    return { ...toSummary(saved), token };
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await this.tokens.delete({ id, userId });
    if (!result.affected) throw new NotFoundException('Access token not found');
  }

  async authenticate(token: string): Promise<AccessTokenIdentity | null> {
    if (!TOKEN_PATTERN.test(token)) return null;
    const found = await this.tokens.findOne({
      where: { tokenHash: hashAccessToken(token) },
      relations: { user: true },
    });
    // The relation is null once the account has been soft-deleted.
    if (!found?.user) return null;
    const now = new Date();
    if (found.expiresAt && found.expiresAt <= now) return null;
    if (
      !found.lastUsedAt ||
      now.getTime() - found.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS
    ) {
      await this.tokens.update(found.id, { lastUsedAt: now });
    }
    const { id, email, displayName } = found.user;
    return {
      tokenId: found.id,
      expiresAt: found.expiresAt,
      user: { id, email, displayName },
    };
  }
}

function toSummary(token: AccessToken) {
  return {
    id: token.id,
    name: token.name,
    createdAt: token.createdAt,
    expiresAt: token.expiresAt,
    lastUsedAt: token.lastUsedAt,
  };
}
