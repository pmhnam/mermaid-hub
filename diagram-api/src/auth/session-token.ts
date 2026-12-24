import { verify } from 'argon2';
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateRefreshToken(): { sessionId: string; token: string } {
  const sessionId = randomUUID();
  return {
    sessionId,
    token: `${sessionId}.${randomBytes(48).toString('base64url')}`,
  };
}

export function parseRefreshSessionId(token?: string): string | null {
  if (!token) return null;
  const separator = token.indexOf('.');
  const sessionId = separator > 0 ? token.slice(0, separator) : '';
  return UUID_PATTERN.test(sessionId) && token.length > separator + 32
    ? sessionId
    : null;
}

// Tokens carry 384 random bits, so there is nothing to guess and a fast hash is
// enough. Passwords are different: those stay with argon2.
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function verifyRefreshToken(
  hashValue: string,
  token: string,
): Promise<boolean> {
  // Sessions from before the change to SHA-256, until they are used or expire.
  if (hashValue.startsWith('$argon2')) return verify(hashValue, token);
  const stored = Buffer.from(hashValue);
  const presented = Buffer.from(hashRefreshToken(token));
  return (
    stored.length === presented.length && timingSafeEqual(stored, presented)
  );
}
