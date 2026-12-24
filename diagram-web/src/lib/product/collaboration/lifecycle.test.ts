import { describe, expect, it, vi } from 'vitest';
import type { CollaborationTicket } from '../types';
import { reconnectDelay, ticketsAhead, websocketProviderAddress } from './lifecycle';

describe('collaboration lifecycle helpers', () => {
  it('builds the exact backend websocket path for y-websocket room joining', () => {
    expect(
      websocketProviderAddress('https://api.example.test', '/ws/collaboration', 'https://app.test')
    ).toEqual({ room: 'collaboration', serverUrl: 'wss://api.example.test/ws' });
  });

  it('bounds reconnect backoff', () => {
    expect(reconnectDelay(0)).toBe(250);
    expect(reconnectDelay(20)).toBe(10_000);
  });
});

describe('ticketsAhead', () => {
  const ticket = (name: string): CollaborationTicket => ({
    expiresAt: '2026-12-24T00:00:00Z',
    role: 'editor',
    ticket: name,
    websocketPath: '/ws/collaboration'
  });

  it('asks for the first ticket at once and uses every ticket once', async () => {
    const load = vi
      .fn<() => Promise<CollaborationTicket>>()
      .mockResolvedValueOnce(ticket('first'))
      .mockResolvedValueOnce(ticket('second'));
    const next = ticketsAhead(load);
    expect(load).toHaveBeenCalledOnce();

    expect((await next()).ticket).toBe('first');
    expect(load).toHaveBeenCalledOnce();
    expect((await next()).ticket).toBe('second');
  });

  it('reports an early failure to the first connection, and lets the next one try again', async () => {
    const load = vi
      .fn<() => Promise<CollaborationTicket>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(ticket('later'));
    const next = ticketsAhead(load);
    // Long enough for an unhandled rejection to be noticed.
    await new Promise((resolve) => setTimeout(resolve, 10));

    await expect(next()).rejects.toThrow('offline');
    expect((await next()).ticket).toBe('later');
  });
});
