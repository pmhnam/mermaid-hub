import type { TicketLoader } from './lifecycle';
import {
  presenceColor,
  readPresence,
  readPreviewCursors,
  type PresenceUser,
  type PreviewCursorPosition,
  type RemotePreviewCursor
} from './presence';
import { reconnectDelay, websocketProviderAddress } from './lifecycle';
import { isEqual } from 'lodash-es';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { parseVisualLayout, type VisualLayout } from '$/visual/layout';

export type CollaborationStatus = 'connecting' | 'disconnected' | 'error' | 'synced';

const layoutKeys = ['arrangement', 'edgeRoutes', 'engine', 'mode', 'offsets'] as const;

type Provider = WebsocketProvider;
type ProviderFactory = (
  serverUrl: string,
  room: string,
  doc: Y.Doc,
  options: ConstructorParameters<typeof WebsocketProvider>[3]
) => Provider;

export interface CollaborationIdentity {
  displayName: string;
  email?: string;
  id: string;
}

interface ControllerOptions {
  apiBaseUrl: string;
  browserOrigin: string;
  diagramId: string;
  getTicket: TicketLoader;
  providerFactory?: ProviderFactory;
  schedule?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  user: CollaborationIdentity;
}

export class CollaborativeDocumentController {
  readonly doc = new Y.Doc();
  readonly code = this.doc.getText('code');
  readonly config = this.doc.getText('config');
  readonly layout = this.doc.getMap<unknown>('visualLayout');
  error = '';
  presence: PresenceUser[] = [];
  previewCursors: RemotePreviewCursor[] = [];
  role: 'editor' | 'owner' | 'viewer' = 'viewer';
  status: CollaborationStatus = 'disconnected';
  synced = false;

  private readonly listeners = new Set<() => void>();
  private provider?: Provider;
  private reconnectAttempt = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  private connecting = false;
  private generation = 0;

  constructor(private readonly options: ControllerOptions) {}

  get awareness(): Provider['awareness'] {
    if (!this.provider) throw new Error('Collaboration provider is not initialized');
    return this.provider.awareness;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setPreviewCursor(position: PreviewCursorPosition | null): void {
    this.provider?.awareness.setLocalStateField('previewCursor', position);
  }

  getVisualLayout(): VisualLayout | undefined {
    return parseVisualLayout({
      arrangement: this.layout.get('arrangement'),
      edgeRoutes: this.layout.get('edgeRoutes'),
      engine: this.layout.get('engine'),
      mode: this.layout.get('mode'),
      offsets: this.layout.get('offsets')
    });
  }

  setVisualLayout(layout: VisualLayout | undefined): void {
    this.doc.transact(() => this.writeLayout(layout));
  }

  setDocumentAndVisualLayout(code: string, config: string, layout: VisualLayout | undefined): void {
    this.doc.transact(() => {
      const currentCode = this.code.toString();
      if (currentCode !== code) {
        let start = 0;
        while (start < currentCode.length && currentCode[start] === code[start]) start++;
        let currentEnd = currentCode.length;
        let nextEnd = code.length;
        while (
          currentEnd > start &&
          nextEnd > start &&
          currentCode[currentEnd - 1] === code[nextEnd - 1]
        ) {
          currentEnd--;
          nextEnd--;
        }
        this.code.delete(start, currentEnd - start);
        this.code.insert(start, code.slice(start, nextEnd));
      }
      if (this.config.toString() !== config) {
        this.config.delete(0, this.config.length);
        this.config.insert(0, config);
      }
      this.writeLayout(layout);
    });
  }

  async start(): Promise<void> {
    await this.connect();
  }

  destroy(): void {
    this.destroyed = true;
    this.generation += 1;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.provider?.awareness.setLocalState(null);
    this.disposeProvider();
    this.doc.destroy();
    this.listeners.clear();
  }

  /** Whatever is set here goes to everyone in full, so what is still the same is left alone. */
  private writeLayout(layout: VisualLayout | undefined): void {
    if (!layout) {
      this.layout.clear();
      return;
    }
    for (const key of layoutKeys) {
      const value = layout[key];
      if (value === undefined) this.layout.delete(key);
      else if (!isEqual(value, this.layout.get(key))) this.layout.set(key, value);
    }
  }

  private async connect(): Promise<void> {
    if (this.destroyed || this.connecting) return;
    this.connecting = true;
    const generation = ++this.generation;
    this.status = 'connecting';
    this.emit();
    try {
      const ticket = await this.options.getTicket();
      if (this.destroyed || generation !== this.generation) return;
      const address = websocketProviderAddress(
        this.options.apiBaseUrl,
        ticket.websocketPath,
        this.options.browserOrigin
      );
      const previousAwareness = this.provider?.awareness;
      this.disposeProvider();
      const factory =
        this.options.providerFactory ??
        ((serverUrl, room, doc, options) => new WebsocketProvider(serverUrl, room, doc, options));
      const provider = factory(address.serverUrl, address.room, this.doc, {
        awareness: previousAwareness,
        connect: false,
        disableBc: true,
        params: { diagramId: this.options.diagramId, ticket: ticket.ticket },
        shouldReconnect: () => false
      });
      this.provider = provider;
      this.role = ticket.role;
      provider.awareness.setLocalStateField('user', {
        color: presenceColor(this.options.user.id),
        displayName: this.options.user.displayName,
        name: this.options.user.displayName,
        userId: this.options.user.id
      } satisfies PresenceUser);
      provider.awareness.on('change', this.handleAwarenessChange);
      provider.on('status', this.handleStatus);
      provider.on('sync', this.handleSync);
      provider.on('connection-close', this.handleClose);
      provider.on('connection-error', this.handleConnectionError);
      provider.connect();
      this.emit();
    } catch (caught) {
      if (this.destroyed || generation !== this.generation) return;
      this.status = 'error';
      this.error = caught instanceof Error ? caught.message : 'Unable to join collaboration';
      this.emit();
      this.scheduleReconnect();
    } finally {
      if (generation === this.generation) this.connecting = false;
    }
  }

  private readonly handleAwarenessChange = (): void => {
    if (!this.provider) return;
    const presence = readPresence(this.provider.awareness, this.doc.clientID);
    const previewCursors = readPreviewCursors(this.provider.awareness, this.doc.clientID);
    // Every move of a cursor ends up here, the own one too. A list that is still the same
    // stays the same object, so that nothing is drawn again for it.
    const hasSamePeople = isEqual(presence, this.presence);
    const hasSameCursors = isEqual(previewCursors, this.previewCursors);
    if (hasSamePeople && hasSameCursors) return;
    if (!hasSamePeople) this.presence = presence;
    if (!hasSameCursors) this.previewCursors = previewCursors;
    this.emit();
  };

  private readonly handleStatus = ({ status }: { status: string }): void => {
    if (status !== 'connected') {
      this.status = status === 'connecting' ? 'connecting' : 'disconnected';
      this.emit();
    }
  };

  private readonly handleSync = (synced: boolean): void => {
    this.synced = synced;
    if (synced) {
      this.reconnectAttempt = 0;
      this.error = '';
      this.status = 'synced';
    }
    this.emit();
  };

  private readonly handleClose = (): void => {
    if (this.destroyed) return;
    this.synced = false;
    this.status = 'disconnected';
    this.emit();
    this.scheduleReconnect();
  };

  private readonly handleConnectionError = (): void => {
    this.error = 'Collaboration connection failed';
    this.status = 'error';
    this.emit();
  };

  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectTimer) return;
    const schedule = this.options.schedule ?? setTimeout;
    this.reconnectTimer = schedule(() => {
      this.reconnectTimer = undefined;
      this.connecting = false;
      void this.connect();
    }, reconnectDelay(this.reconnectAttempt++));
  }

  private disposeProvider(): void {
    if (!this.provider) return;
    this.provider.awareness.off('change', this.handleAwarenessChange);
    this.provider.off('status', this.handleStatus);
    this.provider.off('sync', this.handleSync);
    this.provider.off('connection-close', this.handleClose);
    this.provider.off('connection-error', this.handleConnectionError);
    this.provider.destroy();
    this.provider = undefined;
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
