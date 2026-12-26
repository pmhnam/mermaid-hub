import type { ConfigService } from '@nestjs/config';
import type { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import { Diagram } from '../../diagrams/entities/diagram.entity.js';
import { ResourceRole } from '../../permissions/permission.types.js';
import {
  canApplySyncMessage,
  createDocumentFromDiagram,
  readDocumentState,
  replaceDocumentState,
  updateSharedText,
  YdocManagerService,
} from './ydoc-manager.service.js';

function client(): WebSocket {
  return {
    OPEN: 1,
    readyState: 1,
    send: vi.fn(),
    close: vi.fn(),
  } as unknown as WebSocket;
}

describe('Y.Doc helpers', () => {
  it('initializes code and config from text when no Yjs snapshot exists', () => {
    const doc = createDocumentFromDiagram({
      currentContent: 'graph TD',
      currentConfig: '{"theme":"dark"}',
      visualLayout: null,
      yjsState: null,
    });

    expect(readDocumentState(doc)).toEqual({
      content: 'graph TD',
      config: '{"theme":"dark"}',
      visualLayout: null,
    });
  });

  it('loads persisted Yjs state and replaces both shared texts atomically', () => {
    const original = new Y.Doc();
    original.getText('code').insert(0, 'persisted');
    original.getText('config').insert(0, 'old config');
    const doc = createDocumentFromDiagram({
      currentContent: 'stale',
      currentConfig: 'stale',
      visualLayout: null,
      yjsState: Buffer.from(Y.encodeStateAsUpdate(original)),
    });

    replaceDocumentState(doc, {
      content: 'restored',
      config: 'new config',
      visualLayout: {
        engine: 'elk',
        mode: 'manual',
        offsets: { A: { x: 12, y: -4 } },
      },
    });
    expect(readDocumentState(doc)).toEqual({
      content: 'restored',
      config: 'new config',
      visualLayout: {
        engine: 'elk',
        mode: 'manual',
        offsets: { A: { x: 12, y: -4 } },
      },
    });
  });

  it('allows viewers to request sync but rejects client document updates', () => {
    expect(canApplySyncMessage(ResourceRole.Viewer, 0)).toBe(true);
    expect(canApplySyncMessage(ResourceRole.Viewer, 1)).toBe(false);
    expect(canApplySyncMessage(ResourceRole.Viewer, 2)).toBe(false);
    expect(canApplySyncMessage(ResourceRole.Editor, 2)).toBe(true);
  });
});

describe('updateSharedText', () => {
  function edit(before: string, after: string) {
    const doc = new Y.Doc();
    const text = doc.getText('code');
    text.insert(0, before);
    const delta = vi.fn();
    text.observe((event) => delta(event.delta));
    doc.transact(() => updateSharedText(text, after));
    return { result: text.toString(), delta };
  }

  it('touches only the span that changed', () => {
    const { result, delta } = edit('A --> B --> C', 'A --> XY --> C');
    expect(result).toBe('A --> XY --> C');
    expect(delta).toHaveBeenCalledWith([
      { retain: 6 },
      { delete: 1 },
      { insert: 'XY' },
    ]);
  });

  it.each([
    ['', 'graph TD'],
    ['graph TD', ''],
    ['aaa', 'aaaa'],
    ['aaaa', 'aa'],
    ['same', 'same'],
    // Emoji sharing their high or low surrogate with the replacement.
    ['x\u{1F600}y', 'x\u{1F601}y'],
    ['x\u{1F600}y', 'x\u{1FA00}y'],
    ['\u{1F600}', '\u{1F600}\u{1F600}'],
  ])('turns %j into %j', (before, after) => {
    expect(edit(before, after).result).toBe(after);
  });
});

describe('YdocManagerService lifecycle', () => {
  it('deduplicates concurrent room loading and persists on last disconnect', async () => {
    const diagram = Object.assign(new Diagram(), {
      id: 'diagram-1',
      currentContent: 'graph TD',
      currentConfig: '',
      yjsState: null,
    });
    const repository = {
      findOne: vi.fn().mockResolvedValue(diagram),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    const config = {
      get: vi.fn((_key: string, fallback: number) => fallback),
    } as unknown as ConfigService;
    const manager = new YdocManagerService(
      repository as never,
      { query: vi.fn() } as never,
      config,
    );
    const first = client();
    const second = client();

    await Promise.all([
      manager.connect('diagram-1', first, 'user-1', ResourceRole.Editor),
      manager.connect('diagram-1', second, 'user-2', ResourceRole.Viewer),
    ]);
    expect(repository.findOne).toHaveBeenCalledTimes(1);
    expect(manager.isRoomActive('diagram-1')).toBe(true);

    await manager.disconnect('diagram-1', first);
    expect(repository.update).not.toHaveBeenCalled();
    await manager.disconnect('diagram-1', second);
    expect(repository.update).toHaveBeenCalledWith(
      'diagram-1',
      expect.objectContaining({
        currentContent: 'graph TD',
        currentConfig: '',
        yjsState: expect.any(Buffer),
      }),
    );
    expect(manager.isRoomActive('diagram-1')).toBe(false);
    await manager.beforeApplicationShutdown();
  });

  it('disconnects a user from every affected active room', async () => {
    const repository = {
      findOne: vi.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(
          Object.assign(new Diagram(), {
            id: where.id,
            currentContent: '',
            currentConfig: '',
            yjsState: null,
          }),
        ),
      ),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    const config = {
      get: vi.fn((_key: string, fallback: number) => fallback),
    } as unknown as ConfigService;
    const manager = new YdocManagerService(
      repository as never,
      { query: vi.fn() } as never,
      config,
    );
    const first = client();
    const second = client();

    await manager.connect('diagram-1', first, 'user-1', ResourceRole.Editor);
    await manager.connect('diagram-2', second, 'user-1', ResourceRole.Editor);
    manager.disconnectUserFromDiagrams(
      ['diagram-1', 'diagram-2', 'inactive'],
      'user-1',
    );

    expect(first.close).toHaveBeenCalledWith(
      4403,
      'Diagram permission changed',
    );
    expect(second.close).toHaveBeenCalledWith(
      4403,
      'Diagram permission changed',
    );
    await manager.beforeApplicationShutdown();
  });

  it('creates at most one checkpoint per interval while autosaves create none', async () => {
    vi.useFakeTimers();
    const diagram = Object.assign(new Diagram(), {
      id: 'diagram-1',
      ownerId: 'owner-1',
      versionSeq: 0,
      currentContent: '',
      currentConfig: '',
      yjsState: null,
    });
    const repository = {
      findOne: vi.fn().mockResolvedValue(diagram),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    const versionSaves: unknown[] = [];
    const diagramQuery = {
      setLock: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue(diagram),
    };
    const transactionManager = {
      getRepository: vi.fn(() => ({
        createQueryBuilder: vi.fn(() => diagramQuery),
      })),
      create: vi.fn((entity, values) => Object.assign(new entity(), values)),
      save: vi.fn(async (entity, value) => {
        if (entity.name === 'DiagramVersion') {
          value.id = `version-${versionSaves.length + 1}`;
          versionSaves.push(value);
        }
        return value;
      }),
    };
    const dataSource = {
      query: vi.fn(),
      transaction: vi.fn(async (operation) => operation(transactionManager)),
    };
    const config = {
      get: vi.fn((key: string, fallback: number) => {
        if (key === 'COLLABORATION_SAVE_DEBOUNCE_MS') return 10;
        if (key === 'COLLABORATION_CHECKPOINT_INTERVAL_MS') return 100;
        return fallback;
      }),
    } as unknown as ConfigService;
    const manager = new YdocManagerService(
      repository as never,
      dataSource as never,
      config,
    );
    const socket = client();
    const source = new Y.Doc();

    await manager.connect(diagram.id, socket, 'editor-1', ResourceRole.Editor);
    for (let index = 0; index < 20; index += 1) {
      source.getText('code').insert(index, 'x');
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 0);
      syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(source));
      await manager.handleMessage(
        diagram.id,
        socket,
        Buffer.from(encoding.toUint8Array(encoder)),
      );
    }

    await vi.advanceTimersByTimeAsync(10);
    expect(repository.update).toHaveBeenCalledOnce();
    expect(versionSaves).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(90);
    expect(versionSaves).toHaveLength(1);
    expect(versionSaves[0]).toMatchObject({
      versionNumber: 1,
      type: 'checkpoint',
      createdById: 'editor-1',
    });

    await vi.advanceTimersByTimeAsync(100);
    expect(versionSaves).toHaveLength(1);
    await manager.beforeApplicationShutdown();
    source.destroy();
    vi.useRealTimers();
  });
});

describe('saving a room', () => {
  const layout = { engine: 'elk', mode: 'manual', offsets: {} };

  function storedState(content: string, visualLayout?: typeof layout): Buffer {
    const doc = new Y.Doc();
    doc.getText('code').insert(0, content);
    for (const [key, value] of Object.entries(visualLayout ?? {})) {
      doc.getMap('visualLayout').set(key, value);
    }
    return Buffer.from(Y.encodeStateAsUpdate(doc));
  }

  async function open(row: Partial<Diagram>) {
    const diagram = Object.assign(new Diagram(), {
      id: 'diagram-1',
      ownerId: 'owner-1',
      currentContent: 'graph TD',
      currentConfig: '',
      visualLayout: null,
      yjsState: storedState('graph TD'),
      ...row,
    });
    const repository = {
      findOne: vi.fn().mockResolvedValue(diagram),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    const manager = new YdocManagerService(
      repository as never,
      { query: vi.fn() } as never,
      {
        get: vi.fn((_key: string, fallback: number) => fallback),
      } as unknown as ConfigService,
    );
    const socket = client();
    await manager.connect(diagram.id, socket, 'editor-1', ResourceRole.Editor);
    return {
      close: () => manager.disconnect(diagram.id, socket),
      edit: (text: string) => {
        const source = new Y.Doc();
        source.getText('code').insert(0, text);
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, 0);
        syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(source));
        return manager.handleMessage(
          diagram.id,
          socket,
          Buffer.from(encoding.toUint8Array(encoder)),
        );
      },
      manager,
      update: repository.update,
    };
  }

  it('writes nothing when the diagram was only looked at', async () => {
    const room = await open({});
    await room.close();
    expect(room.update).not.toHaveBeenCalled();
    await room.manager.beforeApplicationShutdown();
    expect(room.update).not.toHaveBeenCalled();
  });

  it('writes an edit once', async () => {
    const room = await open({});
    await room.edit('%% note\n');
    await room.close();
    expect(room.update).toHaveBeenCalledOnce();
    expect(room.update.mock.calls[0][1].currentContent).toContain('%% note');
    await room.manager.beforeApplicationShutdown();
    expect(room.update).toHaveBeenCalledOnce();
  });

  it.each([
    ['the text was seeded from the row', { yjsState: null }],
    ['the layout was seeded from the row', { visualLayout: layout }],
    ['the row holds other text', { currentContent: 'graph LR' }],
    [
      'the row holds another layout',
      {
        visualLayout: layout,
        yjsState: storedState('graph TD', { ...layout, engine: 'dagre' }),
      },
    ],
  ])('writes on close when %s', async (_reason, row) => {
    const room = await open(row);
    await room.close();
    expect(room.update).toHaveBeenCalledOnce();
    await room.manager.beforeApplicationShutdown();
  });

  it('stores a seeded document while it is still open', async () => {
    vi.useFakeTimers();
    const room = await open({ yjsState: null });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(room.update).toHaveBeenCalledOnce();

    // A server that starts again from that row does not repeat the text.
    const tab = createDocumentFromDiagram(room.update.mock.calls[0][1]);
    const restarted = createDocumentFromDiagram(room.update.mock.calls[0][1]);
    Y.applyUpdate(restarted, Y.encodeStateAsUpdate(tab));
    expect(readDocumentState(restarted).content).toBe('graph TD');

    await room.close();
    expect(room.update).toHaveBeenCalledOnce();
    await room.manager.beforeApplicationShutdown();
    vi.useRealTimers();
  });

  it('keeps the same layout stored in another key order as saved', async () => {
    const room = await open({
      visualLayout: { offsets: {}, mode: 'manual', engine: 'elk' },
      yjsState: storedState('graph TD', layout),
    });
    await room.close();
    expect(room.update).not.toHaveBeenCalled();
    await room.manager.beforeApplicationShutdown();
  });

  it('tries again after a failed write', async () => {
    const room = await open({});
    room.update.mockRejectedValueOnce(new Error('database is away'));
    await room.edit('%% note\n');
    await room.close();
    await room.manager.beforeApplicationShutdown();
    expect(room.update).toHaveBeenCalledTimes(2);
    expect(room.update.mock.calls[1][1].currentContent).toContain('%% note');
  });

  it('writes a restored state even when the text did not change', async () => {
    const room = await open({ currentContent: '', yjsState: storedState('') });
    await room.manager.replaceActiveState('diagram-1', {
      content: '',
      config: '',
      visualLayout: null,
    });
    expect(room.update).toHaveBeenCalledOnce();
    await room.manager.beforeApplicationShutdown();
  });
});

describe('YdocManagerService persistence', () => {
  const DEBOUNCE_MS = 3_000;

  function setup(yjsState: Buffer | null = null) {
    const row = Object.assign(new Diagram(), {
      id: 'diagram-1',
      currentContent: 'A-->B',
      currentConfig: '{}',
      visualLayout: null,
      yjsState,
    });
    const repository = {
      findOne: vi.fn(async () => Object.assign(new Diagram(), row)),
      update: vi.fn(async (_id: string, values: Partial<Diagram>) => {
        Object.assign(row, values);
      }),
    };
    const dataSource = {
      query: vi.fn(async (_sql: string, [, state]: [string, Buffer]) => {
        row.yjsState = state;
      }),
    };
    const config = {
      get: vi.fn((_key: string, fallback: number) => fallback),
    } as unknown as ConfigService;
    const start = () =>
      new YdocManagerService(repository as never, dataSource as never, config);
    return { repository, dataSource, row, start };
  }

  async function type(
    manager: YdocManagerService,
    diagramId: string,
    socket: WebSocket,
    text: string,
    source = new Y.Doc(),
  ) {
    source.getText('code').insert(0, text);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 0);
    syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(source));
    await manager.handleMessage(
      diagramId,
      socket,
      Buffer.from(encoding.toUint8Array(encoder)),
    );
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps one history for a diagram opened before and after a crash', async () => {
    const { row, start } = setup();
    await start().connect('diagram-1', client(), 'user', ResourceRole.Editor);
    const tab = new Y.Doc();
    Y.applyUpdate(tab, row.yjsState!);

    // The first process is gone without having saved anything else.
    const server = createDocumentFromDiagram(row);
    Y.applyUpdate(server, Y.encodeStateAsUpdate(tab));
    expect(readDocumentState(server).content).toBe('A-->B');
  });

  it('does not rewrite a history that exists', async () => {
    const doc = new Y.Doc();
    doc.getText('code').insert(0, 'kept');
    const { dataSource, start } = setup(
      Buffer.from(Y.encodeStateAsUpdate(doc)),
    );
    await start().connect('diagram-1', client(), 'user', ResourceRole.Editor);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('continues the history a returning tab holds when a version is restored', () => {
    const { row, start } = setup();
    const tab = createDocumentFromDiagram(row);
    row.yjsState = Buffer.from(Y.encodeStateAsUpdate(tab));
    row.yjsState = start().replacePersistedState(row, {
      content: 'restored',
      config: '{}',
      visualLayout: null,
    });
    const server = createDocumentFromDiagram(row);
    Y.applyUpdate(server, Y.encodeStateAsUpdate(tab));
    expect(readDocumentState(server).content).toBe('restored');
  });

  it('saves during steady typing instead of waiting for a pause', async () => {
    const { repository, start } = setup();
    const manager = start();
    const socket = client();
    const source = new Y.Doc();
    await manager.connect('diagram-1', socket, 'user', ResourceRole.Editor);
    for (let second = 0; second < 11; second += 1) {
      await type(manager, 'diagram-1', socket, 'x', source);
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(repository.update).toHaveBeenCalledOnce();
    await manager.beforeApplicationShutdown();
  });

  it('keeps an abandoned room until its changes are saved', async () => {
    const { repository, row, start } = setup();
    const manager = start();
    const socket = client();
    await manager.connect('diagram-1', socket, 'user', ResourceRole.Editor);
    await type(manager, 'diagram-1', socket, 'unsaved ');
    repository.update.mockRejectedValue(new Error('database is down'));

    await expect(
      manager.disconnect('diagram-1', socket),
    ).resolves.toBeUndefined();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(row.currentContent).toBe('A-->B');

    repository.update.mockImplementation(async (_id, values) => {
      Object.assign(row, values);
    });
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
    expect(row.currentContent).toContain('unsaved ');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('saves every room on shutdown even when one of them fails', async () => {
    const { repository, start } = setup();
    const manager = start();
    const sockets = [client(), client()];
    await manager.connect('diagram-1', sockets[0], 'user', ResourceRole.Editor);
    await manager.connect('diagram-2', sockets[1], 'user', ResourceRole.Editor);
    await type(manager, 'diagram-1', sockets[0], 'x');
    await type(manager, 'diagram-2', sockets[1], 'x');
    repository.update.mockRejectedValueOnce(new Error('database is down'));

    await manager.beforeApplicationShutdown();

    expect(repository.update.mock.calls.map(([id]) => id)).toEqual([
      'diagram-1',
      'diagram-2',
    ]);
    for (const socket of sockets) {
      expect(socket.close).toHaveBeenCalledWith(1012, 'Server is restarting');
    }
    await expect(
      manager.connect('diagram-1', client(), 'user', ResourceRole.Editor),
    ).rejects.toThrow('shutting down');
  });
});
