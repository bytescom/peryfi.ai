const mockGetSetting = jest.fn();
const mockSetSetting = jest.fn();
const mockVaultGet = jest.fn();

// appLock reads the durable marker from the settings table and the hash from secure storage.
// Mock both so resolveLockState's fail-closed decision can be exercised in isolation.
jest.mock('../../src/db/queries/settings', () => ({
  getSetting: (...args: unknown[]) => mockGetSetting(...args),
  setSetting: (...args: unknown[]) => mockSetSetting(...args),
}));
jest.mock('../../src/lib/security/vault', () => ({
  vaultGet: (...args: unknown[]) => mockVaultGet(...args),
  vaultSet: jest.fn(),
  vaultDelete: jest.fn(),
}));
// Avoid loading native crypto helpers that resolveLockState never uses.
jest.mock('../../src/utils/pin', () => ({
  hashPin: jest.fn(),
  isPinShape: jest.fn(),
  lockDelayMs: jest.fn(),
  pinMatches: jest.fn(),
}));
jest.mock('../../src/utils/bytes', () => ({
  randomBytes: jest.fn(),
  toHex: jest.fn(),
}));

import { resolveLockState } from '../../src/lib/security/appLock';

describe('resolveLockState', () => {
  beforeEach(() => {
    mockGetSetting.mockReset();
    mockSetSetting.mockReset();
    mockVaultGet.mockReset();
    mockSetSetting.mockResolvedValue(undefined);
  });

  it('opens without touching secure storage when the PIN was cleared (marker 0)', async () => {
    mockGetSetting.mockResolvedValue('0');

    await expect(resolveLockState()).resolves.toBe('open');
    expect(mockVaultGet).not.toHaveBeenCalled();
  });

  it('locks and adopts the marker for a legacy PIN with no marker yet', async () => {
    mockGetSetting.mockImplementation(async (key: unknown) => (key === 'pin_enabled' ? null : null));
    mockVaultGet.mockResolvedValue('hash-value');

    await expect(resolveLockState()).resolves.toBe('locked');
    expect(mockSetSetting).toHaveBeenCalledWith('pin_enabled', '1');
  });

  it('opens a fresh install with no marker and no hash, writing no marker', async () => {
    mockGetSetting.mockResolvedValue(null);
    mockVaultGet.mockResolvedValue(null);

    await expect(resolveLockState()).resolves.toBe('open');
    expect(mockSetSetting).not.toHaveBeenCalled();
  });

  it('locks when the marker is set and the hash is present', async () => {
    mockGetSetting.mockImplementation(async (key: unknown) => (key === 'pin_enabled' ? '1' : null));
    mockVaultGet.mockResolvedValue('hash-value');

    await expect(resolveLockState()).resolves.toBe('locked');
    expect(mockSetSetting).not.toHaveBeenCalled();
  });

  it('opens and self-heals the marker when a claimed PIN hash is gone', async () => {
    mockGetSetting.mockImplementation(async (key: unknown) => (key === 'pin_enabled' ? '1' : null));
    mockVaultGet.mockResolvedValue(null);

    await expect(resolveLockState()).resolves.toBe('open');
    expect(mockSetSetting).toHaveBeenCalledWith('pin_enabled', '0');
  });

  it('locks when app_lock_enabled is 1 without requiring an in-app vault hash', async () => {
    mockGetSetting.mockImplementation(async (key: unknown) => (key === 'app_lock_enabled' ? '1' : null));
    mockVaultGet.mockResolvedValue(null);

    await expect(resolveLockState()).resolves.toBe('locked');
    expect(mockVaultGet).not.toHaveBeenCalled();
  });

  it('fails CLOSED when a PIN exists but secure storage cannot be read', async () => {
    mockGetSetting.mockImplementation(async (key: unknown) => (key === 'pin_enabled' ? '1' : null));
    mockVaultGet.mockRejectedValue(new Error('secure store unavailable'));

    await expect(resolveLockState()).resolves.toBe('locked');
  });

  it('fails CLOSED when the settings marker itself is unreadable', async () => {
    mockGetSetting.mockRejectedValue(new Error('db not ready'));

    await expect(resolveLockState()).resolves.toBe('locked');
  });
});
