import { Platform } from 'react-native';
import { setSessionFromUrl, setSupabaseClient } from '../../src/lib/supabase';

describe('setSessionFromUrl OAuth Callback Handler', () => {
  let mockSetSession: jest.Mock;
  let mockExchangeCodeForSession: jest.Mock;
  const realOS = Platform.OS;

  beforeEach(() => {
    mockSetSession = jest.fn().mockResolvedValue({
      data: { session: { user: { id: 'test-user-123' } } },
      error: null,
    });
    mockExchangeCodeForSession = jest.fn().mockResolvedValue({
      data: { session: { user: { id: 'test-user-456' } } },
      error: null,
    });

    setSupabaseClient({
      auth: {
        setSession: mockSetSession,
        exchangeCodeForSession: mockExchangeCodeForSession,
        onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: realOS, configurable: true, writable: true });
    delete (global as { window?: unknown }).window;
  });

  it('sets session from peryfi:// hash fragment tokens (legacy implicit fallback)', async () => {
    const url =
      'peryfi://(tabs)#access_token=test_access_token_abc&refresh_token=test_refresh_token_xyz&token_type=bearer&expires_in=3600';
    const result = await setSessionFromUrl(url);

    expect(result).toEqual({ handled: true, success: true });
    expect(mockSetSession).toHaveBeenCalledWith({
      access_token: 'test_access_token_abc',
      refresh_token: 'test_refresh_token_xyz',
    });
  });

  it('exchanges authorization code from the query string (PKCE primary path)', async () => {
    const url = 'peryfi://(tabs)?code=auth_code_999';
    const result = await setSessionFromUrl(url);

    expect(result).toEqual({ handled: true, success: true });
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('auth_code_999');
  });

  it('exchanges authorization code with trailing hash fragment', async () => {
    const url = 'peryfi://(tabs)?code=auth_code_pkce#_=_';
    const result = await setSessionFromUrl(url);

    expect(result).toEqual({ handled: true, success: true });
    expect(mockExchangeCodeForSession).toHaveBeenCalledWith('auth_code_pkce');
  });

  it('deduplicates a repeated authorization code without calling exchangeCodeForSession twice', async () => {
    const url = 'peryfi://(tabs)?code=auth_code_once_only';
    const firstResult = await setSessionFromUrl(url);
    expect(firstResult).toEqual({ handled: true, success: true });
    expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);

    const secondResult = await setSessionFromUrl(url);
    expect(secondResult).toEqual({ handled: true, success: true });
    expect(mockExchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('returns unhandled when no valid auth parameters exist', async () => {
    const url = 'peryfi://(tabs)';
    const result = await setSessionFromUrl(url);

    expect(result).toEqual({ handled: false, success: false });
    expect(mockSetSession).not.toHaveBeenCalled();
    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('ignores auth params arriving on an untrusted deep-link scheme', async () => {
    const result = await setSessionFromUrl('evilapp://(tabs)?code=stolen_code');

    expect(result).toEqual({ handled: false, success: false });
    expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    expect(mockSetSession).not.toHaveBeenCalled();
  });

  it('ignores token fragments arriving on an https URL in native mode', async () => {
    const result = await setSessionFromUrl('https://evil.example/#access_token=a&refresh_token=b');

    expect(result).toEqual({ handled: false, success: false });
    expect(mockSetSession).not.toHaveBeenCalled();
  });

  describe('web origin validation', () => {
    beforeEach(() => {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true, writable: true });
      (global as { window?: unknown }).window = { location: { origin: 'http://localhost:8081' } };
    });

    it('accepts a same-origin callback with fragment tokens', async () => {
      const result = await setSessionFromUrl(
        'http://localhost:8081/#access_token=web_acc&refresh_token=web_ref'
      );

      expect(result).toEqual({ handled: true, success: true });
      expect(mockSetSession).toHaveBeenCalledWith({
        access_token: 'web_acc',
        refresh_token: 'web_ref',
      });
    });

    it('rejects a cross-origin callback carrying tokens', async () => {
      const result = await setSessionFromUrl(
        'http://evil.example/#access_token=x&refresh_token=y'
      );

      expect(result).toEqual({ handled: false, success: false });
      expect(mockSetSession).not.toHaveBeenCalled();
    });
  });

  describe('OAuth errors returned through the redirect', () => {
    it('maps access_denied to a cancelled-or-denied message', async () => {
      const result = await setSessionFromUrl(
        'peryfi://(tabs)?error=access_denied&error_description=User+denied+access'
      );

      expect(result.handled).toBe(true);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Google sign-in was cancelled or permission was denied.');
      expect(mockSetSession).not.toHaveBeenCalled();
      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    });

    it('falls back to error_description for unknown error codes', async () => {
      const result = await setSessionFromUrl(
        'peryfi://(tabs)?error=server_error&error_description=Backend+blew+up'
      );

      expect(result.handled).toBe(true);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Backend blew up');
    });

    it('reports a failed code exchange as a handled failure with friendly copy', async () => {
      mockExchangeCodeForSession.mockResolvedValueOnce({
        data: { session: null },
        error: { message: 'invalid request: code verifier mismatch' },
      });
      const result = await setSessionFromUrl('peryfi://(tabs)?code=expired_code');

      expect(result.handled).toBe(true);
      expect(result.success).toBe(false);
      expect(result.error).toContain('could not be verified');
    });
  });
});
