import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { OAuth2Client } from 'google-auth-library';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';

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
const password = 'google-link-password-123';
const databaseDescribe = process.env.DATABASE_URL ? describe : describe.skip;

databaseDescribe('PostgreSQL Google account linking (e2e)', () => {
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
        email: `google-link-${randomUUID()}@example.test`,
        password,
      })
      .expect(201);
    return body as Session;
  };

  const linked = async ({ accessToken }: Session): Promise<unknown> =>
    (
      await http()
        .get('/api/auth/google/link')
        .auth(accessToken, { type: 'bearer' })
        .expect(200)
    ).body;

  /** Google answers with this identity, and the browser returns with its cookie. */
  const returnFromGoogle = async (
    url: string,
    cookies: string,
    { email, subject }: { email: string; subject: string },
  ): Promise<{ cookies: string; location: string }> => {
    const sent = new URL(url).searchParams;
    vi.spyOn(OAuth2Client.prototype, 'getToken').mockResolvedValue({
      tokens: { id_token: 'signed' },
    } as never);
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: subject,
        email,
        email_verified: true,
        name: 'Ada',
        nonce: sent.get('nonce'),
      }),
    } as never);
    const response = await http()
      .get('/api/auth/google/callback')
      .query({ code: 'code', state: sent.get('state') })
      .set('Cookie', cookies)
      .expect(302);
    return {
      cookies: String(response.headers['set-cookie']),
      location: response.headers.location,
    };
  };

  const link = async (
    { accessToken }: Session,
    identity: { email: string; subject: string },
  ) => {
    const { body, headers } = await http()
      .post('/api/auth/google/link')
      .auth(accessToken, { type: 'bearer' })
      .expect(200);
    return returnFromGoogle(
      (body as { url: string }).url,
      String(headers['set-cookie']),
      identity,
    );
  };

  const signIn = async (identity: { email: string; subject: string }) => {
    const { headers } = await http().get('/api/auth/google').expect(302);
    return returnFromGoogle(headers.location, headers['set-cookie'], identity);
  };

  it('lets a password account sign in with Google once it is connected', async () => {
    const ada = await register();
    const google = { email: ada.user.email, subject: randomUUID() };
    expect(await linked(ada)).toEqual({ available: true, linked: false });

    // The same email alone never opens an existing account.
    expect((await signIn(google)).location).toContain('google=account_exists');

    const result = await link(ada, google);
    expect(result.location).toBe('https://app.example/login?google=linked');
    expect(result.cookies).not.toContain('diagram_refresh');
    expect(await linked(ada)).toEqual({ available: true, linked: true });

    const session = await signIn(google);
    expect(session.location).toContain('google=success');
    const { body } = await http()
      .post('/api/auth/refresh')
      .set('Cookie', /diagram_refresh=[^;]+/.exec(session.cookies)![0])
      .expect(200);
    expect((body as Session).user.id).toBe(ada.user.id);

    await http()
      .post('/api/auth/login')
      .send({ email: ada.user.email, password })
      .expect(200);
    await http()
      .post('/api/auth/google/link')
      .auth(ada.accessToken, { type: 'bearer' })
      .expect(409);
  });

  it('keeps one Google account to one account, and the first one connected', async () => {
    const [ada, grace] = [await register(), await register()];
    const google = { email: 'other@example.test', subject: randomUUID() };
    expect((await link(ada, google)).location).toContain('google=linked');
    expect((await link(grace, google)).location).toContain('google=link_taken');
    expect(await linked(grace)).toEqual({ available: true, linked: false });

    // Two attempts started side by side: the second must not replace the first.
    const start = () =>
      http()
        .post('/api/auth/google/link')
        .auth(grace.accessToken, { type: 'bearer' })
        .expect(200);
    const attempts = [await start(), await start()];
    const subjects = [randomUUID(), randomUUID()];
    const results: string[] = [];
    for (const [index, { body, headers }] of attempts.entries()) {
      const { location } = await returnFromGoogle(
        (body as { url: string }).url,
        String(headers['set-cookie']),
        { email: 'other@example.test', subject: subjects[index] },
      );
      results.push(new URL(location).searchParams.get('google')!);
    }
    expect(results).toEqual(['linked', 'link_failed']);
    const [row] = await app
      .get(DataSource)
      .query('SELECT google_subject FROM users WHERE id = $1', [grace.user.id]);
    expect(row.google_subject).toBe(subjects[0]);
  });

  it('needs a session, which the signed attempt is not', async () => {
    await http().get('/api/auth/google/link').expect(401);
    await http().post('/api/auth/google/link').expect(401);
    const ada = await register();
    const { headers } = await http()
      .post('/api/auth/google/link')
      .auth(ada.accessToken, { type: 'bearer' })
      .expect(200);
    const attempt = /google_login_attempt=([^;]+)/.exec(
      String(headers['set-cookie']),
    )![1];
    const response = await http()
      .get('/api/auth/me')
      .auth(attempt, { type: 'bearer' });
    expect(response.status).toBe(401);
  });
});
