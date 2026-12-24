import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { OAuth2Client } from 'google-auth-library';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

interface Session {
  accessToken: string;
  user: { id: string; email: string };
}

const settings = {
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_REDIRECT_URI: 'https://app.example/api/auth/google/callback',
  APP_URL: 'https://app.example',
};
const password = 'google-login-password-123';
const databaseDescribe = process.env.DATABASE_URL ? describe : describe.skip;

databaseDescribe('PostgreSQL Google sign-in (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    for (const [name, value] of Object.entries(settings))
      vi.stubEnv(name, value);
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  const http = () => request(app.getHttpServer());

  const register = async (): Promise<Session> => {
    const { body } = await http()
      .post('/api/auth/register')
      .send({
        displayName: 'Ada',
        email: `google-login-${randomUUID()}@example.test`,
        password,
      })
      .expect(201);
    return body as Session;
  };

  /** Google confirms this identity. Returns the result and who is signed in. */
  const signIn = async (email: string, subject: string, verified = true) => {
    const start = await http().get('/api/auth/google').expect(302);
    const sent = new URL(start.headers.location).searchParams;
    vi.spyOn(OAuth2Client.prototype, 'getToken').mockResolvedValue({
      tokens: { id_token: 'signed' },
    } as never);
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: subject,
        email,
        email_verified: verified,
        name: 'Ada',
        nonce: sent.get('nonce'),
      }),
    } as never);
    const { headers } = await http()
      .get('/api/auth/google/callback')
      .query({ code: 'code', state: sent.get('state') })
      .set('Cookie', String(start.headers['set-cookie']))
      .expect(302);
    const result = new URL(headers.location).searchParams.get('google');
    const cookie = /diagram_refresh=[^;]+/.exec(String(headers['set-cookie']));
    if (!cookie) return { result };
    const { body } = await http()
      .post('/api/auth/refresh')
      .set('Cookie', cookie[0])
      .expect(200);
    return { result, userId: (body as Session).user.id };
  };

  it('opens the password account with the same email, which keeps its password', async () => {
    const { user } = await register();
    const google = randomUUID();
    const signedIn = { result: 'success', userId: user.id };
    expect(await signIn(user.email.toUpperCase(), google)).toEqual(signedIn);
    // The Google account counts from now on, also after its email changes.
    expect(await signIn('renamed@example.test', google)).toEqual(signedIn);
    await http()
      .post('/api/auth/login')
      .send({ email: user.email, password })
      .expect(200);
    expect(await signIn(user.email, randomUUID())).toEqual({
      result: 'account_exists',
    });
  });

  it('does not open an account for an email Google has not verified', async () => {
    const { user } = await register();
    expect(await signIn(user.email, randomUUID(), false)).toEqual({
      result: 'failed',
    });
  });

  it('does not accept the signed attempt as an access token', async () => {
    const { headers } = await http().get('/api/auth/google').expect(302);
    const attempt = /google_login_attempt=([^;]+)/.exec(
      String(headers['set-cookie']),
    )![1];
    await http()
      .get('/api/auth/me')
      .auth(attempt, { type: 'bearer' })
      .expect(401);
  });
});
