import { Platform } from 'react-native';
import {
  ALLOWED_DEV_TEST_EMAIL,
  getDevTestEmail,
  getWebOAuthRedirectUrl,
  hasDevTestCredentials,
  hasWebOAuthCallbackInUrl,
  signInWithDevTestAccount,
  signInWithWebGoogle,
} from '../../src/lib/auth/webGoogleSignIn';

describe('Web Google Sign-In & Dev Test Login Helpers', () => {
  const realOS = Platform.OS;
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true, writable: true });
    (globalThis as { window?: unknown }).window = {
      location: { origin: 'http://localhost:8081', href: 'http://localhost:8081/onboarding' },
    };
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: realOS, configurable: true, writable: true });
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
    jest.restoreAllMocks();
  });

  it('builds web redirect URL from window.location.origin', () => {
    expect(getWebOAuthRedirectUrl()).toBe('http://localhost:8081/');
    expect(getWebOAuthRedirectUrl('https://peryfi.example/')).toBe('https://peryfi.example/');
  });

  it('detects OAuth callback parameters in query string and hash fragment', () => {
    expect(hasWebOAuthCallbackInUrl('http://localhost:8081/?code=abc123')).toBe(true);
    expect(hasWebOAuthCallbackInUrl('http://localhost:8081/#access_token=tok&refresh_token=ref')).toBe(true);
    expect(hasWebOAuthCallbackInUrl('http://localhost:8081/#error=access_denied')).toBe(true);
    expect(hasWebOAuthCallbackInUrl('http://localhost:8081/?error=server_error')).toBe(true);
    expect(hasWebOAuthCallbackInUrl('http://localhost:8081/onboarding')).toBe(false);
    expect(hasWebOAuthCallbackInUrl('http://localhost:8081/?tab=overview')).toBe(false);
  });

  it('gates dev test login strictly to __DEV__ on web and disables on native Android', async () => {
    expect(hasDevTestCredentials()).toBe(true);
    expect(getDevTestEmail()).toBe(ALLOWED_DEV_TEST_EMAIL);

    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true, writable: true });
    expect(hasDevTestCredentials()).toBe(false);
    expect(getDevTestEmail()).toBeNull();

    const deniedOnAndroid = await signInWithDevTestAccount(
      { auth: { signInWithPassword: jest.fn() } } as any,
      { email: ALLOWED_DEV_TEST_EMAIL, password: 'test-password' }
    );
    expect(deniedOnAndroid.success).toBe(false);
  });

  it('rejects any email other than test@peryfi.app or empty password without calling Supabase', async () => {
    const mockSignInWithPassword = jest.fn();
    const client = { auth: { signInWithPassword: mockSignInWithPassword } } as any;

    const wrongEmail = await signInWithDevTestAccount(client, {
      email: 'someoneelse@gmail.com',
      password: 'test-password',
    });
    expect(wrongEmail.success).toBe(false);
    expect(wrongEmail.error).toContain('test@peryfi.app');
    expect(mockSignInWithPassword).not.toHaveBeenCalled();

    const emptyPassword = await signInWithDevTestAccount(client, {
      email: 'test@peryfi.app',
      password: '   ',
    });
    expect(emptyPassword.success).toBe(false);
    expect(emptyPassword.error).toBe('Please enter the password.');
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('signs in with test@peryfi.app (case-insensitive) and password on web', async () => {
    const mockSignInWithPassword = jest.fn().mockResolvedValue({
      data: { session: { user: { id: 'usr-test-1', email: 'test@peryfi.app' } } },
      error: null,
    });

    const res = await signInWithDevTestAccount(
      { auth: { signInWithPassword: mockSignInWithPassword } } as any,
      { email: '  Test@Peryfi.app ', password: 'simple-password' }
    );

    expect(res.success).toBe(true);
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: 'test@peryfi.app',
      password: 'simple-password',
    });
  });

  it('initiates Google PKCE OAuth redirect on web', async () => {
    const mockSignInWithOAuth = jest.fn().mockResolvedValue({
      data: { url: 'https://supabase.co/auth/v1/authorize?provider=google' },
      error: null,
    });

    const res = await signInWithWebGoogle({
      auth: { signInWithOAuth: mockSignInWithOAuth },
    } as any);

    expect(res.success).toBe(true);
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: 'http://localhost:8081/',
        skipBrowserRedirect: true,
      },
    });
    expect((globalThis as any).window.location.href).toBe(
      'https://supabase.co/auth/v1/authorize?provider=google'
    );
  });
});
