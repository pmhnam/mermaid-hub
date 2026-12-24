import type { CollaborationTicket } from '../types';

export const reconnectDelay = (attempt: number): number =>
  Math.min(10_000, 250 * 2 ** Math.min(attempt, 6));

export const websocketProviderAddress = (
  apiBaseUrl: string,
  websocketPath: string,
  browserOrigin: string
): { room: string; serverUrl: string } => {
  const url = new URL(websocketPath, apiBaseUrl || browserOrigin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const segments = url.pathname.split('/').filter(Boolean);
  const room = segments.pop();
  if (!room) throw new Error('Collaboration websocket path must include a room');
  url.pathname = `/${segments.join('/')}`;
  url.search = '';
  url.hash = '';
  return { room, serverUrl: url.toString().replace(/\/$/, '') };
};

export type TicketLoader = () => Promise<CollaborationTicket>;

/** Asks for the first ticket at once, while the diagram itself is still being loaded. */
export const ticketsAhead = (load: TicketLoader): TicketLoader => {
  let first: Promise<CollaborationTicket> | undefined = load();
  // A failure is for whoever connects with it. It must not count as unhandled before that.
  first.catch(() => undefined);
  return () => {
    const ticket = first ?? load();
    first = undefined;
    return ticket;
  };
};
