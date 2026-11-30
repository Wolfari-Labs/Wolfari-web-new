import { describe, expect, it } from 'vitest';
import { MOCK_LOGIN, createMockAuthRepository } from './auth-repository.mock';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe('mock auth repository', () => {
  it('starts signed out when asked and remembers log in and log out across reloads', async () => {
    const storage = memoryStorage();
    const first = createMockAuthRepository({ signedIn: false, remember: storage });
    expect(await first.restore()).toBeNull();

    await first.login(MOCK_LOGIN.email, MOCK_LOGIN.password);
    const reloaded = createMockAuthRepository({ signedIn: false, remember: storage });
    expect((await reloaded.restore())?.email).toBe(MOCK_LOGIN.email);

    await reloaded.logout();
    const again = createMockAuthRepository({ signedIn: false, remember: storage });
    expect(await again.restore()).toBeNull();
  });

  it('rejects a wrong password like the API does', async () => {
    const auth = createMockAuthRepository({ signedIn: false });
    await expect(auth.login(MOCK_LOGIN.email, 'nope')).rejects.toMatchObject({ status: 401 });
  });
});
