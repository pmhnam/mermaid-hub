import {
  Client,
  StreamableHTTPClientTransport,
  type CallToolResult,
} from '@modelcontextprotocol/client';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';

interface Session {
  accessToken: string;
  user: { id: string; email: string };
}

const databaseDescribe = process.env.DATABASE_URL ? describe : describe.skip;

databaseDescribe('PostgreSQL MCP endpoint (e2e)', () => {
  let app: INestApplication;
  let origin: string;
  const cleanups: (() => unknown)[] = [];

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    origin = `127.0.0.1:${port}`;
  });

  afterAll(async () => {
    for (const cleanup of cleanups) await cleanup();
    await app?.close();
  });

  it('accepts only live access tokens, and only on the MCP endpoint', async () => {
    const owner = await register('owner');
    const { id, token } = await createToken(owner);
    const list = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: {},
    };
    const post = (bearer?: string) => {
      const call = request(app.getHttpServer())
        .post('/api/mcp')
        .set('Accept', 'application/json, text/event-stream');
      if (bearer) void call.set('Authorization', `Bearer ${bearer}`);
      return call.send(list);
    };

    await post().expect(401).expect('WWW-Authenticate', 'Bearer');
    await post(owner.accessToken).expect(401);
    await post(token).expect(200);
    await rest({ ...owner, accessToken: token })
      .get('/api/workspaces')
      .expect(401);
    await rest({ ...owner, accessToken: token })
      .post('/api/auth/access-tokens')
      .send({ name: 'minted by a token' })
      .expect(401);

    const listed = await rest(owner).get('/api/auth/access-tokens').expect(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].lastUsedAt).not.toBeNull();
    expect(JSON.stringify(listed.body)).not.toContain(token);

    await request(app.getHttpServer())
      .get('/api/mcp')
      .set('Authorization', `Bearer ${token}`)
      .set('Accept', 'text/event-stream')
      .expect(405);

    await rest(await register('other'))
      .delete(`/api/auth/access-tokens/${id}`)
      .expect(404);
    await rest(owner).delete(`/api/auth/access-tokens/${id}`).expect(204);
    await post(token)
      .expect(401)
      .expect('WWW-Authenticate', 'Bearer error="invalid_token"');
  });

  it.each(['legacy', 'auto'] as const)(
    'serves the tool list to %s protocol clients',
    async (mode) => {
      const client = await connectClient(await register('owner'), mode);
      const { tools } = await client.listTools();
      expect(tools.map(({ name }) => name).sort()).toEqual([
        'add_comment',
        'create_diagram',
        'create_folder',
        'edit_diagram',
        'get_diagram',
        'list_comments',
        'list_diagrams',
        'list_versions',
        'list_workspaces',
        'organize_diagram',
        'replace_diagram',
        'resolve_comment',
        'restore_version',
        'save_version',
      ]);
      const workspaces = await callJson(client, 'list_workspaces');
      expect(workspaces).toMatchObject([{ kind: 'personal', role: 'owner' }]);
    },
  );

  it('edits a diagram that someone has open, and keeps it recoverable', async () => {
    const owner = await register('owner');
    const client = await connectClient(owner);
    const [workspace] = await callJson(client, 'list_workspaces');

    const broken = await call(client, 'create_diagram', {
      workspaceId: workspace.id,
      title: 'Broken',
      code: 'graph TD\n  A[ --> B',
    });
    expect(broken.isError).toBe(true);
    expect(text(broken)).toContain('Nothing was saved');

    const created = await callJson(client, 'create_diagram', {
      workspaceId: workspace.id,
      title: 'Checkout flow',
      code: 'graph TD\n  A --> B',
    });
    expect(created).toMatchObject({ syntax: 'valid', folderId: null });
    const diagramId = created.id as string;

    const browser = await openInBrowser(owner, diagramId);
    const code = browser.getText('code');
    expect(code.toString()).toBe('graph TD\n  A --> B');

    // The agent sees typing that has not reached the database yet.
    code.insert(code.length, '\n  B --> C');
    await vi.waitFor(async () =>
      expect(await readCode(client, diagramId)).toBe(
        'graph TD\n  A --> B\n  B --> C',
      ),
    );

    const stale = await call(client, 'replace_diagram', {
      diagramId,
      revision: created.revision,
      code: 'graph TD\n  X --> Y',
    });
    expect(stale.isError).toBe(true);
    expect(text(stale)).toContain('changed since this revision');

    await callJson(client, 'edit_diagram', {
      diagramId,
      edits: [{ oldText: 'A --> B', newText: 'A[Start 🚀] --> B' }],
    });
    const edited = 'graph TD\n  A[Start 🚀] --> B\n  B --> C';
    await vi.waitFor(() => expect(code.toString()).toBe(edited));

    const rejected = await call(client, 'edit_diagram', {
      diagramId,
      edits: [{ oldText: 'B --> C', newText: 'B[ --> C' }],
    });
    expect(rejected.isError).toBe(true);
    expect(await readCode(client, diagramId)).toBe(edited);

    const versions = await callJson(client, 'list_versions', { diagramId });
    expect(versions).toMatchObject([
      { versionNumber: 1, type: 'checkpoint', message: 'Before MCP edit' },
    ]);
    expect(await readCode(client, diagramId, versions[0].id)).toBe(
      'graph TD\n  A --> B\n  B --> C',
    );
    await callJson(client, 'restore_version', {
      diagramId,
      versionId: versions[0].id,
    });
    await vi.waitFor(() =>
      expect(code.toString()).toBe('graph TD\n  A --> B\n  B --> C'),
    );
  });

  it('persists edits made while nobody has the diagram open', async () => {
    const owner = await register('owner');
    const client = await connectClient(owner);
    const [workspace] = await callJson(client, 'list_workspaces');
    const { id: diagramId, revision } = await callJson(
      client,
      'create_diagram',
      {
        workspaceId: workspace.id,
        title: 'Offline',
        code: 'graph TD\n  A --> B',
      },
    );
    const replaced = await callJson(client, 'replace_diagram', {
      diagramId,
      revision,
      code: 'graph LR\n  A --> Z',
      config: '{"theme":"dark"}',
    });
    expect(replaced.syntax).toBe('valid');

    const stored = await rest(owner)
      .get(`/api/diagrams/${diagramId}`)
      .expect(200);
    expect(stored.body.currentContent).toBe('graph LR\n  A --> Z');
    const browser = await openInBrowser(owner, diagramId);
    expect(browser.getText('code').toString()).toBe('graph LR\n  A --> Z');
    expect(browser.getText('config').toString()).toBe('{"theme":"dark"}');
  });

  it('applies workspace permissions to every caller', async () => {
    const owner = await register('owner');
    const viewer = await register('viewer');
    const client = await connectClient(owner);
    const [workspace] = await callJson(client, 'list_workspaces');
    const folder = await callJson(client, 'create_folder', {
      workspaceId: workspace.id,
      name: 'Payments',
    });
    const { id: diagramId } = await callJson(client, 'create_diagram', {
      workspaceId: workspace.id,
      title: 'Shared',
      code: 'graph TD\n  Needle --> B',
    });

    const viewerClient = await connectClient(viewer);
    const hidden = await call(viewerClient, 'get_diagram', { diagramId });
    expect(hidden.isError).toBe(true);

    await rest(owner)
      .post(`/api/diagrams/${diagramId}/members`)
      .send({ email: viewer.user.email, role: 'viewer' })
      .expect(201);
    expect(await readCode(viewerClient, diagramId)).toContain('Needle');
    const denied = await call(viewerClient, 'edit_diagram', {
      diagramId,
      edits: [{ oldText: 'Needle', newText: 'Pwned' }],
    });
    expect(denied.isError).toBe(true);
    expect(text(denied)).toBe('Insufficient diagram permission');

    const comment = await callJson(viewerClient, 'add_comment', {
      diagramId,
      body: 'Rename this node',
      target: 'Needle',
    });
    await callJson(client, 'resolve_comment', {
      diagramId,
      commentId: comment.id,
    });
    expect(await callJson(client, 'list_comments', { diagramId })).toEqual([
      expect.objectContaining({ body: 'Rename this node', resolved: true }),
    ]);

    await callJson(client, 'organize_diagram', {
      diagramId,
      title: 'Moved',
      folderId: folder.id,
    });
    const found = await callJson(client, 'list_diagrams', { query: 'needle' });
    expect(found).toMatchObject([
      {
        folders: [{ path: 'Payments' }],
        diagrams: [{ id: diagramId, title: 'Moved', folderId: folder.id }],
      },
    ]);
    const missed = await callJson(client, 'list_diagrams', { query: 'absent' });
    expect(missed[0].diagrams).toEqual([]);
  });

  function rest(session: Session) {
    return request
      .agent(app.getHttpServer())
      .set('Authorization', `Bearer ${session.accessToken}`);
  }

  async function register(name: string): Promise<Session> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        email: `${name}-${crypto.randomUUID()}@example.test`,
        password: 'correct-horse-battery-staple',
        displayName: name,
      })
      .expect(201);
    return response.body as Session;
  }

  async function createToken(session: Session) {
    const response = await rest(session)
      .post('/api/auth/access-tokens')
      .send({ name: 'e2e' })
      .expect(201);
    return response.body as { id: string; token: string };
  }

  async function connectClient(
    session: Session,
    mode: 'legacy' | 'auto' = 'auto',
  ): Promise<Client> {
    const { token } = await createToken(session);
    const client = new Client(
      { name: 'e2e', version: '1.0.0' },
      { versionNegotiation: { mode } },
    );
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://${origin}/api/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    cleanups.push(() => client.close());
    return client;
  }

  async function openInBrowser(
    session: Session,
    diagramId: string,
  ): Promise<Y.Doc> {
    const { body } = await rest(session)
      .post(`/api/diagrams/${diagramId}/collaboration-ticket`)
      .expect(201);
    const doc = new Y.Doc();
    const provider = new WebsocketProvider(
      `ws://${origin}/ws`,
      'collaboration',
      doc,
      {
        WebSocketPolyfill: WebSocket as never,
        disableBc: true,
        params: { diagramId, ticket: body.ticket },
      },
    );
    cleanups.push(() => {
      provider.destroy();
      doc.destroy();
    });
    await vi.waitFor(() => expect(provider.synced).toBe(true), 5_000);
    return doc;
  }
});

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult;
}

function text(result: CallToolResult, index = 0): string {
  const block = result.content[index];
  if (block?.type !== 'text') throw new Error('Expected a text block');
  return block.text;
}

async function callJson(
  client: Client,
  name: string,
  args?: Record<string, unknown>,
) {
  const result = await call(client, name, args);
  if (result.isError) throw new Error(`${name}: ${text(result)}`);
  return JSON.parse(text(result));
}

async function readCode(
  client: Client,
  diagramId: string,
  versionId?: string,
): Promise<string> {
  const result = await call(client, 'get_diagram', { diagramId, versionId });
  if (result.isError) throw new Error(text(result));
  return text(result, 1);
}
