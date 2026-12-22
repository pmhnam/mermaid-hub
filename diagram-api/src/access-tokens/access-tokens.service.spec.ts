import type { Repository } from 'typeorm';
import {
  AccessTokensService,
  hashAccessToken,
} from './access-tokens.service.js';
import type { AccessToken } from './entities/access-token.entity.js';

const DAY_MS = 86_400_000;
const user = { id: 'user-1', email: 'a@example.test', displayName: 'Ada' };

function setup(found: Partial<AccessToken> | null = null) {
  const repository = {
    create: vi.fn((value: Partial<AccessToken>) => value),
    save: vi.fn((value: Partial<AccessToken>) =>
      Promise.resolve({ ...value, id: 'token-1', createdAt: new Date() }),
    ),
    findOne: vi.fn().mockResolvedValue(found),
    update: vi.fn(),
    delete: vi.fn().mockResolvedValue({ affected: 0 }),
  };
  const service = new AccessTokensService(
    repository as unknown as Repository<AccessToken>,
  );
  return { repository, service };
}

const token = `mhub_${'a'.repeat(43)}`;

describe('AccessTokensService', () => {
  it('returns the secret once and stores only its hash', async () => {
    const { repository, service } = setup();
    const created = await service.create('user-1', { name: 'Claude' });

    expect(created.token).toMatch(/^mhub_[\w-]{43}$/);
    const stored = repository.save.mock.calls[0][0];
    expect(stored.tokenHash).toBe(hashAccessToken(created.token));
    expect(JSON.stringify(stored)).not.toContain(created.token);
    expect(created).not.toHaveProperty('tokenHash');
  });

  it('expires after 90 days unless told otherwise', async () => {
    const { service } = setup();
    const days = async (expiresInDays?: number | null) => {
      const { expiresAt } = await service.create('user-1', {
        name: 'x',
        expiresInDays,
      });
      return expiresAt && Math.round((+expiresAt - Date.now()) / DAY_MS);
    };
    expect(await days()).toBe(90);
    expect(await days(30)).toBe(30);
    expect(await days(null)).toBeNull();
  });

  it('authenticates a live token and records its use', async () => {
    const { repository, service } = setup({
      id: 'token-1',
      expiresAt: new Date(Date.now() + DAY_MS),
      lastUsedAt: null,
      user: user as never,
    });
    expect(await service.authenticate(token)).toMatchObject({
      tokenId: 'token-1',
      user,
    });
    expect(repository.update).toHaveBeenCalledOnce();
  });

  it('does not write on every request', async () => {
    const { repository, service } = setup({
      id: 'token-1',
      expiresAt: null,
      lastUsedAt: new Date(),
      user: user as never,
    });
    expect(await service.authenticate(token)).not.toBeNull();
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('rejects expired tokens, deleted accounts and malformed values', async () => {
    const expired = setup({
      expiresAt: new Date(Date.now() - 1),
      user: user as never,
    });
    expect(await expired.service.authenticate(token)).toBeNull();

    const orphaned = setup({ expiresAt: null, user: null as never });
    expect(await orphaned.service.authenticate(token)).toBeNull();

    const malformed = setup();
    expect(await malformed.service.authenticate('eyJhbGciOi.x.y')).toBeNull();
    expect(malformed.repository.findOne).not.toHaveBeenCalled();
  });

  it('only revokes tokens of the calling user', async () => {
    const { repository, service } = setup();
    await expect(service.remove('user-2', 'token-1')).rejects.toThrow(
      'Access token not found',
    );
    expect(repository.delete).toHaveBeenCalledWith({
      id: 'token-1',
      userId: 'user-2',
    });
  });
});
