import { describe, expect, it, vi } from 'vitest';
import { WebsocketProvider } from 'y-websocket';
import type * as Y from 'yjs';
import { CollaborativeDocumentController } from './CollaborativeDocumentController';

class FakeAwareness {
  others: Record<string, unknown>[] = [];
  private state: Record<string, unknown> = {};
  private listeners = new Set<() => void>();
  getStates() {
    return new Map([this.state, ...this.others].map((state, index) => [index + 1, state]));
  }
  getLocalState() {
    return this.state;
  }
  setLocalState(value: Record<string, unknown> | null) {
    this.state = value ?? {};
  }
  setLocalStateField(key: string, value: unknown) {
    this.state[key] = value;
  }
  on(_event: string, listener: () => void) {
    this.listeners.add(listener);
  }
  off(_event: string, listener: () => void) {
    this.listeners.delete(listener);
  }
  change(others: Record<string, unknown>[]) {
    this.others = others;
    for (const listener of this.listeners) listener();
  }
}

class FakeProvider {
  awareness = new FakeAwareness();
  private handlers = new Map<string, Set<(...arguments_: never[]) => void>>();
  connect = vi.fn();
  destroy = vi.fn();
  on(name: string, handler: (...arguments_: never[]) => void) {
    const handlers = this.handlers.get(name) ?? new Set();
    handlers.add(handler);
    this.handlers.set(name, handlers);
  }
  off(name: string, handler: (...arguments_: never[]) => void) {
    this.handlers.get(name)?.delete(handler);
  }
  emit(name: string) {
    for (const handler of this.handlers.get(name) ?? []) handler();
  }
}

describe('CollaborativeDocumentController', () => {
  it('keeps relationship routes through collaboration updates and clears them on auto-layout', () => {
    const controller = new CollaborativeDocumentController({
      apiBaseUrl: '',
      browserOrigin: 'https://app.example.test',
      diagramId: 'diagram-1',
      getTicket: vi.fn(),
      user: { displayName: 'Ada', id: 'user-1' }
    });
    const layout = {
      arrangement: {
        version: 1 as const,
        assignments: [{ tableId: 'A', service: 'Orders', database: 'orders' }]
      },
      edgeRoutes: { '["A","B",0]': [{ x: 120, y: 100 }] },
      engine: 'elk' as const,
      mode: 'manual' as const,
      offsets: {}
    };
    controller.setVisualLayout(layout);
    expect(controller.getVisualLayout()).toEqual(layout);
    controller.setDocumentAndVisualLayout('erDiagram\nA ||--o{ B : has', '{}', layout);
    expect(controller.getVisualLayout()).toEqual(layout);
    controller.setVisualLayout({ engine: 'elk', mode: 'auto', offsets: {} });
    expect(controller.getVisualLayout()?.edgeRoutes).toBeUndefined();
    expect(controller.getVisualLayout()?.arrangement).toBeUndefined();
    controller.destroy();
  });
  it('sends only the parts of the layout that changed', () => {
    const controller = new CollaborativeDocumentController({
      apiBaseUrl: '',
      browserOrigin: 'https://app.example.test',
      diagramId: 'diagram-1',
      getTicket: vi.fn(),
      user: { displayName: 'Ada', id: 'user-1' }
    });
    const layout = {
      edgeRoutes: { '["A","B",0]': [{ x: 120, y: 100 }] },
      engine: 'elk' as const,
      mode: 'manual' as const,
      offsets: { A: { x: 10, y: 20 } }
    };
    controller.setVisualLayout(layout);
    const changed: string[][] = [];
    controller.layout.observe((event) => changed.push([...event.keysChanged]));
    let updates = 0;
    controller.doc.on('update', () => updates++);

    const moved = { ...layout, offsets: { A: { x: 30, y: 20 } } };
    controller.setVisualLayout(moved);
    expect(changed).toEqual([['offsets']]);
    expect(controller.getVisualLayout()).toEqual(moved);

    controller.setVisualLayout(structuredClone(moved));
    controller.setDocumentAndVisualLayout('', '', structuredClone(moved));
    expect(updates).toBe(1);

    controller.setVisualLayout({ engine: 'elk', mode: 'manual', offsets: moved.offsets });
    expect(changed).toEqual([['offsets'], ['edgeRoutes']]);
    expect(controller.getVisualLayout()?.edgeRoutes).toBeUndefined();
    controller.destroy();
  });
  it('updates code, config, and visual layout in one transaction', () => {
    const controller = new CollaborativeDocumentController({
      apiBaseUrl: 'https://api.example.test',
      browserOrigin: 'https://app.example.test',
      diagramId: 'diagram-1',
      getTicket: vi.fn(),
      user: { displayName: 'Ada Lovelace', id: 'user-1' }
    });
    const originalCode = '---\nconfig:\n  layout: elk\n---\nflowchart LR';
    controller.code.insert(0, originalCode);
    controller.config.insert(0, '{}');
    controller.setVisualLayout({
      engine: 'elk',
      mode: 'manual',
      offsets: { A: { x: 10, y: 20 } }
    });
    let transactionCount = 0;
    let codeChangeCount = 0;
    controller.doc.on('afterTransaction', () => transactionCount++);
    controller.code.observe(() => codeChangeCount++);

    controller.setDocumentAndVisualLayout(
      '---\nconfig:\n  layout: dagre\n---\nflowchart LR',
      '{"layout":"dagre"}',
      undefined
    );

    expect(transactionCount).toBe(1);
    expect(codeChangeCount).toBe(1);
    expect(controller.code.toString()).toContain('layout: dagre');
    expect(controller.config.toString()).toBe('{"layout":"dagre"}');
    expect(controller.getVisualLayout()).toBeUndefined();

    controller.setDocumentAndVisualLayout(
      controller.code.toString(),
      '{"layout":"elk"}',
      undefined
    );
    expect(codeChangeCount).toBe(1);
  });

  it('keeps the list of people while only their cursors move', async () => {
    const provider = new FakeProvider();
    const controller = new CollaborativeDocumentController({
      apiBaseUrl: '',
      browserOrigin: 'https://app.example.test',
      diagramId: 'diagram-1',
      getTicket: async () => ({
        expiresAt: '2026-09-08T00:00:00Z',
        role: 'editor',
        ticket: 'ticket-1',
        websocketPath: '/ws/collaboration'
      }),
      providerFactory: () => provider as unknown as WebsocketProvider,
      user: { displayName: 'Ada', id: 'user-1' }
    });
    await controller.start();
    const grace = { displayName: 'Grace', userId: 'user-2' };
    const cursorAt = (x: number) => ({ previewCursor: { revision: 'r', x, y: 0 }, user: grace });
    provider.awareness.change([cursorAt(1)]);
    const { presence, previewCursors } = controller;
    expect(presence.map(({ displayName }) => displayName)).toContain('Grace');
    const changed = vi.fn();
    controller.subscribe(changed);

    provider.awareness.change([cursorAt(2)]);
    expect(controller.presence).toBe(presence);
    expect(controller.previewCursors).not.toBe(previewCursors);
    expect(controller.previewCursors).toEqual([expect.objectContaining({ x: 2 })]);
    expect(changed).toHaveBeenCalledOnce();

    // The own cursor, or a repeated state: nothing to show.
    provider.awareness.change([cursorAt(2)]);
    expect(changed).toHaveBeenCalledOnce();

    provider.awareness.change([]);
    expect(controller.presence.map(({ displayName }) => displayName)).not.toContain('Grace');
    controller.destroy();
  });

  it('gets a fresh single-use ticket before recreating a provider', async () => {
    const providers: FakeProvider[] = [];
    const tickets = ['ticket-1', 'ticket-2'];
    const params: Record<string, string>[] = [];
    let reconnect: (() => void) | undefined;
    const controller = new CollaborativeDocumentController({
      apiBaseUrl: 'https://api.example.test',
      browserOrigin: 'https://app.example.test',
      diagramId: 'diagram-1',
      getTicket: vi.fn(async () => ({
        expiresAt: '2026-09-08T00:00:00Z',
        role: 'editor' as const,
        ticket: tickets.shift() ?? 'unexpected-ticket',
        websocketPath: '/ws/collaboration'
      })),
      providerFactory: ((
        _serverUrl: string,
        _room: string,
        _doc: Y.Doc,
        options: ConstructorParameters<typeof WebsocketProvider>[3]
      ) => {
        params.push(options?.params ?? {});
        const provider = new FakeProvider();
        providers.push(provider);
        return provider as unknown as WebsocketProvider;
      }) as never,
      schedule: ((callback: () => void) => {
        reconnect = callback;
        return 1;
      }) as never,
      user: { displayName: 'Ada Lovelace', email: 'ada@example.com', id: 'user-1' }
    });

    await controller.start();
    controller.setPreviewCursor({ revision: 'revision-1', x: 10, y: 20 });
    expect(providers[0].awareness.getLocalState()).toMatchObject({
      previewCursor: { revision: 'revision-1', x: 10, y: 20 },
      user: { displayName: 'Ada Lovelace', name: 'Ada Lovelace', userId: 'user-1' }
    });
    providers[0].emit('connection-close');
    reconnect?.();
    await vi.waitFor(() => expect(providers).toHaveLength(2));

    expect(params).toEqual([
      { diagramId: 'diagram-1', ticket: 'ticket-1' },
      { diagramId: 'diagram-1', ticket: 'ticket-2' }
    ]);
    expect(providers[0].destroy).toHaveBeenCalledOnce();
    controller.destroy();
  });
});
