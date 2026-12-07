import { afterEach, describe, expect, it, vi } from 'vitest';
import { micAllowed } from '../src/audio/mic';

const stubPermissions = (permissions: unknown) => vi.stubGlobal('navigator', { permissions });

afterEach(() => vi.unstubAllGlobals());

describe('micAllowed', () => {
  it('ist wahr, wenn der Browser die Freigabe gespeichert hat', async () => {
    const query = vi.fn().mockResolvedValue({ state: 'granted' });
    stubPermissions({ query });
    expect(await micAllowed()).toBe(true);
    expect(query).toHaveBeenCalledWith({ name: 'microphone' });
  });

  it.each(['prompt', 'denied'])('ist falsch bei %s', async (state) => {
    stubPermissions({ query: vi.fn().mockResolvedValue({ state }) });
    expect(await micAllowed()).toBe(false);
  });

  it('ist falsch, wenn die Abfrage fehlschlägt (z. B. Safari kennt "microphone" nicht)', async () => {
    stubPermissions({ query: vi.fn().mockRejectedValue(new TypeError('unsupported')) });
    expect(await micAllowed()).toBe(false);
  });

  it('ist falsch ohne Permissions API', async () => {
    stubPermissions(undefined);
    expect(await micAllowed()).toBe(false);
  });
});
