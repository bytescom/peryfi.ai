import { createMemoryDb } from '../../src/db/memoryDb';
import { SCHEMA_V1 } from '../../src/db/schemaSql';
import { runMigrations } from '../../src/db/migrations';
import { syncUserSettings } from '../../src/utils/syncManager';
import { syncUserProfile, setSupabaseClient } from '../../src/lib/supabase';
import { getSettings, setCurrency, setSetting, getSetting } from '../../src/db/queries/settings';
import { fetchExchangeRate, getCachedExchangeRate } from '../../src/lib/currency/frankfurterService';

jest.mock('../../src/lib/currency/frankfurterService', () => ({
  fetchExchangeRate: jest.fn(),
  getCachedExchangeRate: jest.fn(),
}));

const mockedFetchExchangeRate = fetchExchangeRate as jest.MockedFunction<typeof fetchExchangeRate>;
const mockedGetCachedExchangeRate = getCachedExchangeRate as jest.MockedFunction<
  typeof getCachedExchangeRate
>;

describe('Priority 1 - Issues 6 & 10: User Settings Synchronization & Cross-Device Preferences', () => {
  let db: ReturnType<typeof createMemoryDb>;
  const userId = 'user-test-settings-123';
  let mockSupabase: any;

  beforeEach(() => {
    db = createMemoryDb();
    db.execSync(SCHEMA_V1);
    runMigrations(db);

    mockedGetCachedExchangeRate.mockReset();
    mockedFetchExchangeRate.mockReset();
    mockedGetCachedExchangeRate.mockResolvedValue(null);

    mockSupabase = {
      from: jest.fn(),
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              user: {
                id: userId,
                email: 'test@example.com',
                user_metadata: { name: 'Test User' },
                is_anonymous: false,
              },
            },
          },
        }),
      },
    };
    setSupabaseClient(mockSupabase);
  });

  afterAll(() => {
    setSupabaseClient(null);
  });

  describe('Roaming preferences vs device-specific security isolation', () => {
    it('reconciles cloud roaming preferences into local storage when cloud is newer', async () => {
      // Local device settings
      await setSetting('theme', 'light', db);
      await setSetting('haptic_feedback', '0', db);
      await setSetting('animations', '0', db);
      await setSetting('biometric_unlock', '1', db); // Local device security
      await setSetting('auto_lock_seconds', '30', db); // Local device security
      await setSetting('screenshot_block', '1', db); // Local device security
      await setSetting('user_settings_updated_at', '2026-10-01T00:00:00Z', db);

      // Cloud settings modified on another device at a later date
      const remoteSettings = {
        user_id: userId,
        theme: 'dark',
        haptic_feedback: true,
        animations_enabled: true,
        default_transaction_type: 'income',
        notify_daily: true,
        notify_daily_time: '21:00',
        notify_bills: true,
        notify_recurring: true,
        notify_budget_alert: true,
        biometric_unlock: false, // Different device biometric setting
        auto_lock_seconds: 0, // Different device lock
        screenshot_block: false, // Different device screen block
        updated_at: '2026-10-10T12:00:00Z',
      };

      mockSupabase.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: remoteSettings, error: null }),
          }),
        }),
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
      });

      await syncUserSettings(userId, db);

      // 1. Roaming settings must be updated to match the newer cloud preferences!
      expect(await getSetting('theme', db)).toBe('dark');
      expect(await getSetting('haptic_feedback', db)).toBe('1');
      expect(await getSetting('animations', db)).toBe('1');
      expect(await getSetting('default_transaction_type', db)).toBe('income');
      expect(await getSetting('notify_daily', db)).toBe('1');
      expect(await getSetting('notify_daily_time', db)).toBe('21:00');

      // 2. CRITICAL: Local device security configurations MUST NOT be overwritten by cloud!
      expect(await getSetting('biometric_unlock', db)).toBe('1');
      expect(await getSetting('auto_lock_seconds', db)).toBe('30');
      expect(await getSetting('screenshot_block', db)).toBe('1');
    });

    it('uploads local preferences when local settings are newer', async () => {
      await setSetting('theme', 'dark', db);
      await setSetting('haptic_feedback', '1', db);
      await setSetting('user_settings_updated_at', '2026-10-14T10:00:00Z', db);

      const staleRemoteSettings = {
        user_id: userId,
        theme: 'light',
        haptic_feedback: false,
        updated_at: '2026-10-01T00:00:00Z',
      };

      const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });

      mockSupabase.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: staleRemoteSettings, error: null }),
          }),
        }),
        upsert: mockUpsert,
      });

      await syncUserSettings(userId, db);

      // Local is newer, so it must upsert local preferences to cloud
      expect(mockUpsert).toHaveBeenCalled();
      const payload = mockUpsert.mock.calls[0][0];
      expect(payload.theme).toBe('dark');
      expect(payload.haptic_feedback).toBe(true);
    });

    it('uploads the display currency, ledger base and exchange rate', async () => {
      await setCurrency('USD', { exchangeRate: 0.01053, exchangeRateDate: '2026-10-18' }, db);
      await setSetting('user_settings_updated_at', '2026-10-18T10:00:00Z', db);

      const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });
      mockSupabase.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { user_id: userId, updated_at: '2026-10-01T00:00:00Z' },
              error: null,
            }),
          }),
        }),
        upsert: mockUpsert,
      });

      await syncUserSettings(userId, db);

      const payload = mockUpsert.mock.calls[0][0];
      expect(payload.currency).toBe('USD');
      expect(payload.base_currency).toBe('INR');
      expect(payload.exchange_rate).toBeCloseTo(0.01053, 5);
      expect(payload.exchange_rate_date).toBe('2026-10-18');
      expect(payload.exchange_rate_custom).toBe(false);
    });

    it('applies a cloud display currency together with its exchange rate', async () => {
      await setSetting('currency', 'INR', db);
      await setSetting('base_currency', 'INR', db);
      await setSetting('exchange_rate', '1', db);
      await setSetting('user_settings_updated_at', '2026-10-01T00:00:00Z', db);

      mockSupabase.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                user_id: userId,
                currency: 'USD',
                base_currency: 'INR',
                exchange_rate: 0.01053,
                exchange_rate_date: '2026-10-18',
                exchange_rate_custom: false,
                updated_at: '2026-10-18T12:00:00Z',
              },
              error: null,
            }),
          }),
        }),
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
      });

      await syncUserSettings(userId, db);

      const settings = await getSettings(db);
      expect(settings.currency).toBe('USD');
      expect(settings.baseCurrency).toBe('INR');
      expect(settings.exchangeRate).toBeCloseTo(0.01053, 5);
      expect(settings.exchangeRateDate).toBe('2026-10-18');
      expect(settings.isCustomRate).toBe(false);
    });

    it('adopts a cloud ledger base currency without double converting', async () => {
      await setSetting('currency', 'INR', db);
      await setSetting('base_currency', 'INR', db);
      await setSetting('user_settings_updated_at', '2026-10-01T00:00:00Z', db);

      mockSupabase.from.mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                user_id: userId,
                currency: 'USD',
                base_currency: 'USD',
                exchange_rate: 1,
                exchange_rate_custom: false,
                updated_at: '2026-10-18T12:00:00Z',
              },
              error: null,
            }),
          }),
        }),
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
      });

      await syncUserSettings(userId, db);

      const settings = await getSettings(db);
      expect(settings.currency).toBe('USD');
      expect(settings.baseCurrency).toBe('USD');
      expect(settings.exchangeRate).toBe(1);
    });
  });

  describe('Profile currency and locale roaming sync', () => {
    it('uploads local currency and locale and reconciles remote profile preferences', async () => {
      await setSetting('currency', 'EUR', db);
      await setSetting('locale', 'de-DE', db);

      const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });
      mockSupabase.from.mockReturnValue({
        upsert: mockUpsert,
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { currency: 'EUR', locale: 'de-DE', full_name: 'Test User' },
              error: null,
            }),
          }),
        }),
      });

      const success = await syncUserProfile('Test User', db);
      expect(success).toBe(true);

      expect(mockUpsert).toHaveBeenCalled();
      const profilePayload = mockUpsert.mock.calls[0][0];
      expect(profilePayload.currency).toBe('EUR');
      expect(profilePayload.locale).toBe('de-DE');
      expect(profilePayload.full_name).toBe('Test User');
    });

    it('resolves a real exchange rate instead of assuming 1:1 when roaming currency', async () => {
      await setSetting('currency', 'INR', db);
      await setSetting('base_currency', 'INR', db);
      mockedFetchExchangeRate.mockResolvedValue({
        from: 'INR',
        to: 'USD',
        rate: 0.01053,
        date: '2026-10-18',
        source: 'frankfurter',
      });

      mockSupabase.from.mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { currency: 'USD', locale: 'en-IN', full_name: 'Test User' },
              error: null,
            }),
          }),
        }),
      });

      await syncUserProfile('Test User', db);

      const settings = await getSettings(db);
      expect(settings.currency).toBe('USD');
      expect(settings.baseCurrency).toBe('INR');
      expect(settings.exchangeRate).toBeCloseTo(0.01053, 5);
      expect(settings.exchangeRateDate).toBe('2026-10-18');
      expect(settings.isCustomRate).toBe(false);
    });

    it('prefers a cached rate so roaming works offline', async () => {
      await setSetting('currency', 'INR', db);
      await setSetting('base_currency', 'INR', db);
      mockedGetCachedExchangeRate.mockResolvedValue({
        rate: 0.011,
        date: '2026-10-17',
        timestamp: Date.now(),
      } as Awaited<ReturnType<typeof getCachedExchangeRate>>);

      mockSupabase.from.mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { currency: 'EUR', locale: 'en-IN', full_name: 'Test User' },
              error: null,
            }),
          }),
        }),
      });

      await syncUserProfile('Test User', db);

      expect(mockedFetchExchangeRate).not.toHaveBeenCalled();
      const settings = await getSettings(db);
      expect(settings.currency).toBe('EUR');
      expect(settings.exchangeRate).toBeCloseTo(0.011, 5);
      expect(settings.exchangeRateDate).toBe('2026-10-17');
    });

    it('keeps the local currency when no rate can be resolved', async () => {
      await setSetting('currency', 'INR', db);
      await setSetting('base_currency', 'INR', db);
      mockedFetchExchangeRate.mockRejectedValue(new Error('offline'));

      mockSupabase.from.mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { currency: 'USD', locale: 'en-IN', full_name: 'Test User' },
              error: null,
            }),
          }),
        }),
      });

      await syncUserProfile('Test User', db);

      // Forcing the roaming currency without a rate would silently reinterpret every balance 1:1.
      const settings = await getSettings(db);
      expect(settings.currency).toBe('INR');
      expect(settings.exchangeRate).toBe(1);
    });
  });
});
