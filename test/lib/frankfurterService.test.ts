import {
  fetchExchangeRate,
  getCachedExchangeRate,
  saveCachedExchangeRate,
} from '../../src/lib/currency/frankfurterService';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';

describe('frankfurterService', () => {
  const db = createMemoryDb();
  const originalFetch = global.fetch;

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns rate 1.0 immediately for identical currencies without calling network', async () => {
    const result = await fetchExchangeRate('USD', 'USD', { db });
    expect(result).toMatchObject({
      from: 'USD',
      to: 'USD',
      rate: 1.0,
      source: 'frankfurter',
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fetches live rate via Frankfurter v2 endpoint', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        date: '2026-10-18',
        base: 'USD',
        quote: 'INR',
        rate: 94.93,
      }),
    });

    const result = await fetchExchangeRate('USD', 'INR', { db });
    expect(result).toMatchObject({
      from: 'USD',
      to: 'INR',
      rate: 94.93,
      date: '2026-10-18',
      source: 'frankfurter',
    });

    // Check that it cached the result in SQLite
    const cached = await getCachedExchangeRate('USD', 'INR', db);
    expect(cached?.rate).toBe(94.93);
  });

  it('falls back to v1 endpoint when v2 endpoint fails', async () => {
    // v2 fails
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 404,
    });
    // v1 succeeds
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        amount: 1.0,
        base: 'INR',
        date: '2026-10-16',
        rates: { USD: 0.01053 },
      }),
    });

    const result = await fetchExchangeRate('INR', 'USD', { db });
    expect(result).toMatchObject({
      from: 'INR',
      to: 'USD',
      rate: 0.01053,
      date: '2026-10-16',
      source: 'frankfurter',
    });
  });

  it('reads cached rate when device is offline or network throws', async () => {
    // Pre-cache a rate
    await saveCachedExchangeRate('INR', 'EUR', 0.0097, '2026-10-15', db);

    // Network throws offline TypeError
    (global.fetch as jest.Mock).mockRejectedValue(new Error('Network request failed'));

    const result = await fetchExchangeRate('INR', 'EUR', { db });
    expect(result).toMatchObject({
      from: 'INR',
      to: 'EUR',
      rate: 0.0097,
      date: '2026-10-15',
      source: 'cache',
    });
  });

  it('derives inverse cached rate when reverse pair was stored', async () => {
    // Cache USD -> JPY = 150
    await saveCachedExchangeRate('USD', 'JPY', 150, '2026-10-17', db);

    // Query JPY -> USD offline
    (global.fetch as jest.Mock).mockRejectedValue(new Error('Offline'));

    const result = await fetchExchangeRate('JPY', 'USD', { db });
    expect(result.rate).toBeCloseTo(1 / 150, 4);
    expect(result.source).toBe('cache');
  });

  it('handles pegged AED currency correctly via USD', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        date: '2026-10-18',
        base: 'INR',
        quote: 'USD',
        rate: 0.01053,
      }),
    });

    // AED pegged to USD at 3.6725
    const result = await fetchExchangeRate('INR', 'AED', { db });
    expect(result.rate).toBeCloseTo(0.01053 * 3.6725, 4);
    expect(result.source).toBe('peg');
  });

  it('throws descriptive error when both live network and cache are unavailable', async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error('No internet'));

    await expect(fetchExchangeRate('INR', 'CAD', { db })).rejects.toThrow(
      'Unable to fetch live exchange rate for INR → CAD and no cached rate is available.'
    );
  });
});
