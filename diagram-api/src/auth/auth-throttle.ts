import type { ExecutionContext } from '@nestjs/common';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import { isIPv6 } from 'node:net';

const WINDOW_MS = 15 * 60_000;

/**
 * Groups an address with the others its owner can pick freely: a home IPv6
 * connection usually comes with a whole /64 network.
 */
export function networkOf(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [head, tail] = ip.split('%')[0].toLowerCase().split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros =
    tail === undefined
      ? []
      : Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  return [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':');
}

export function emailOf(request: Record<string, unknown>): string {
  const email = (request.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/**
 * Hashing a password is slow on purpose, so attempts are counted before it.
 * The counters live in this process, like the collaboration rooms.
 */
export const authThrottle: ThrottlerModuleOptions = {
  errorMessage: 'Too many attempts. Please wait a few minutes and try again.',
  throttlers: [
    {
      name: 'network',
      ttl: WINDOW_MS,
      limit: 100,
      getTracker: (request) => networkOf(request.ip as string | undefined),
    },
    {
      name: 'account',
      ttl: WINDOW_MS,
      limit: 10,
      getTracker: (request) =>
        `${networkOf(request.ip as string | undefined)} ${emailOf(request)}`,
      skipIf: (context: ExecutionContext) =>
        !emailOf(context.switchToHttp().getRequest()),
    },
  ],
};
