import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';

const databaseDescribe = process.env.DATABASE_URL ? describe : describe.skip;
const password = 'correct-horse-battery-staple';

async function start(): Promise<NestExpressApplication> {
  const { AppModule } = await import('../src/app.module.js');
  const fixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = fixture.createNestApplication<NestExpressApplication>();
  app.useWebSocketAdapter(new WsAdapter(app));
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0, '127.0.0.1');
  return app;
}

databaseDescribe('PostgreSQL reliability (e2e)', () => {
  let app: NestExpressApplication;
  let token: string;
  let workspaceId: string;

  const call = (method: 'get' | 'post', path: string) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${token}`);

  const create = async (currentContent: string): Promise<string> =>
    (
      await call('post', `/workspaces/${workspaceId}/diagrams`)
        .send({ title: `Reliable ${randomUUID()}`, currentContent })
        .expect(201)
    ).body.id;

  const open = async (id: string, doc = new Y.Doc()) => {
    const { body } = await call(
      'post',
      `/diagrams/${id}/collaboration-ticket`,
    ).expect(201);
    const { port } = app.getHttpServer().address() as AddressInfo;
    const provider = new WebsocketProvider(
      `ws://127.0.0.1:${port}/ws`,
      'collaboration',
      doc,
      {
        WebSocketPolyfill: WebSocket as never,
        disableBc: true,
        params: { diagramId: id, ticket: body.ticket },
        shouldReconnect: () => false,
      },
    );
    await new Promise((resolve) => provider.once('sync', resolve));
    return { doc, provider, text: () => doc.getText('code').toString() };
  };

  beforeAll(async () => {
    app = await start();
    const email = `reliable-${randomUUID()}@example.test`;
    const registered = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, displayName: 'Reliable', password })
      .expect(201);
    token = registered.body.accessToken;
    workspaceId = (await call('get', '/workspaces')).body[0].id;
  });

  afterAll(() => app?.close());

  it('saves fresh edits and keeps one copy when the server restarts', async () => {
    const [untouched, edited] = await Promise.all([
      create('A-->B'),
      create('START'),
    ]);
    const tab = await open(untouched);
    const editor = await open(edited);
    editor.doc.getText('code').insert(5, ' fresh');
    await vi.waitFor(async () => {
      const read = await call('get', `/diagrams/${edited}`);
      // Well within the save delay: the edit has only reached the server.
      expect(read.body.currentContent).toBe('START');
    });
    await new Promise((resolve) => setTimeout(resolve, 200));

    await app.close();
    app = await start();

    const saved = await call('get', `/diagrams/${edited}`).expect(200);
    expect(saved.body.currentContent).toBe('START fresh');
    const returned = await open(untouched, tab.doc);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(returned.text()).toBe('A-->B');
    returned.provider.destroy();
    tab.provider.destroy();
    editor.provider.destroy();
  });

  it('does not mix a restored version with what a sleeping tab holds', async () => {
    const id = await create('ONE');
    const version = await call('post', `/diagrams/${id}/versions`)
      .send({})
      .expect(201);
    const tab = await open(id);
    tab.doc.getText('code').insert(3, ' edited');
    await new Promise((resolve) => setTimeout(resolve, 200));
    tab.provider.destroy();
    await new Promise((resolve) => setTimeout(resolve, 200));
    // A restart also drops the room that was kept in memory.
    await app.close();
    app = await start();
    await call(
      'post',
      `/diagrams/${id}/versions/${version.body.id}/restore`,
    ).expect(201);
    const returned = await open(id, tab.doc);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(returned.text()).toBe('ONE');
    returned.provider.destroy();
  });

  it('limits sign-in attempts per visitor and account', async () => {
    const attempt = (ip: string, email: string) =>
      request(app.getHttpServer())
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({ email, password: 'wrong-password' });
    const email = `guess-${randomUUID()}@example.test`;
    for (let index = 0; index < 10; index += 1) {
      await attempt('203.0.113.1', email).expect(401);
    }
    const blocked = await attempt('203.0.113.1', email.toUpperCase());
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/Too many attempts/);
    // Neither another account nor another visitor is held up by it.
    await attempt('203.0.113.1', `other-${email}`).expect(401);
    await attempt('203.0.113.2', email).expect(401);
  });
});
