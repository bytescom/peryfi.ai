import { Platform } from 'react-native';
import * as ExpoModule from 'expo';
import { GoogleOneTapSignIn, statusCodes } from 'react-native-nitro-google-signin';
import { generateNoncePair, signInWithNativeGoogle } from '../../src/lib/auth/nativeGoogleSignIn';
import { signInWithGoogle, signOut, setSupabaseClient } from '../../src/lib/supabase';
import { sha256Text } from '../../src/utils/sha256';
import { toHex } from '../../src/utils/bytes';

describe('Native Google Sign-In (react-native-nitro-google-signin + signInWithIdToken)', () => {
  const originalPlatformOs = Platform.OS;
  const originalWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const originalWindow = (globalThis as any).window;

  const mockSuccessResponse = (overrides?: Partial<{ idToken: string }>) => ({
    type: 'success' as const,
    data: {
      user: {
        id: 'google-sub-42',
        email: 'existing.user@gmail.com',
        name: 'Existing User',
        givenName: 'Existing',
        familyName: 'User',
        photo: null,
      },
      scopes: ['openid', 'email', 'profile'],
      idToken: overrides?.idToken ?? 'google-jwt-id-token',
      serverAuthCode: null,
    },
  });

  beforeEach(() => {
    (Platform as any).OS = 'android';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID =
      '150157545758-test.apps.googleusercontent.com';
    jest.clearAllMocks();
  });

  afterEach(() => {
    (Platform as any).OS = originalPlatformOs;
    if (originalWebClientId === undefined) {
      delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    } else {
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalWebClientId;
    }
    (globalThis as any).window = originalWindow;
    setSupabaseClient(null);
    jest.restoreAllMocks();
  });

  it('generates rawNonce and matching SHA-256 hashedNonce', () => {
    const { rawNonce, hashedNonce } = generateNoncePair();
    expect(rawNonce).toMatch(/^[a-f0-9]{64}$/);
    expect(hashedNonce).toMatch(/^[a-f0-9]{64}$/);
    expect(hashedNonce).not.toBe(rawNonce);
    expect(hashedNonce).toBe(toHex(sha256Text(rawNonce)));
  });

  it('sends hashedNonce to GoogleOneTapSignIn.configure and rawNonce to Supabase signInWithIdToken while preserving existing UUID', async () => {
    (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce(mockSuccessResponse());

    const existingProdUuid = 'd3e4f5a6-1111-2222-3333-444455556666';
    const mockSignInWithIdToken = jest.fn().mockResolvedValue({
      data: {
        user: { id: existingProdUuid, email: 'existing.user@gmail.com' },
        session: {
          access_token: 'sb-access-token',
          user: { id: existingProdUuid, email: 'existing.user@gmail.com' },
        },
      },
      error: null,
    });

    setSupabaseClient({
      auth: {
        signInWithIdToken: mockSignInWithIdToken,
      },
    });

    const result = await signInWithGoogle();

    expect(result.success).toBe(true);
    expect(GoogleOneTapSignIn.checkPlayServices).toHaveBeenCalledTimes(1);

    const configureArg = (GoogleOneTapSignIn.configure as jest.Mock).mock.calls[0][0];
    const idTokenCall = mockSignInWithIdToken.mock.calls[0][0];

    expect(configureArg.webClientId).toBe('150157545758-test.apps.googleusercontent.com');
    expect(idTokenCall.provider).toBe('google');
    expect(idTokenCall.token).toBe('google-jwt-id-token');
    expect(configureArg.nonce).toBe(toHex(sha256Text(idTokenCall.nonce)));
  });

  it('falls back to createAccount and presentExplicitSignIn when noSavedCredentialFound is returned', async () => {
    (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce({
      type: 'noSavedCredentialFound',
      data: null,
    });
    (GoogleOneTapSignIn.createAccount as jest.Mock).mockResolvedValueOnce({
      type: 'noSavedCredentialFound',
      data: null,
    });
    (GoogleOneTapSignIn.presentExplicitSignIn as jest.Mock).mockResolvedValueOnce(
      mockSuccessResponse({ idToken: 'explicit-id-token' })
    );

    const result = await signInWithNativeGoogle();

    expect(GoogleOneTapSignIn.signIn).toHaveBeenCalledTimes(1);
    expect(GoogleOneTapSignIn.createAccount).toHaveBeenCalledTimes(1);
    expect(GoogleOneTapSignIn.presentExplicitSignIn).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: 'success',
      idToken: 'explicit-id-token',
      rawNonce: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
  });

  it('returns cancelled without error when user dismisses the native Google sheet', async () => {
    (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce({
      type: 'cancelled',
      data: null,
    });

    setSupabaseClient({
      auth: {
        signInWithIdToken: jest.fn(),
      },
    });

    const result = await signInWithGoogle();
    expect(result.success).toBe(false);
    expect(result.cancelled).toBe(true);
    expect(result.error).toContain('cancelled');
  });

  it('rejects empty ID token cleanly without calling Supabase', async () => {
    (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce(
      mockSuccessResponse({ idToken: '   ' })
    );

    const mockSignInWithIdToken = jest.fn();
    setSupabaseClient({ auth: { signInWithIdToken: mockSignInWithIdToken } });

    const result = await signInWithGoogle();
    expect(result.success).toBe(false);
    expect(result.error).toContain('ID token');
    expect(mockSignInWithIdToken).not.toHaveBeenCalled();
  });

  it('handles Play Services unavailable error cleanly on Android', async () => {
    (GoogleOneTapSignIn.checkPlayServices as jest.Mock).mockRejectedValueOnce({
      code: statusCodes.PLAY_SERVICES_NOT_AVAILABLE,
      message: 'Google Play Services missing',
    });

    setSupabaseClient({ auth: { signInWithIdToken: jest.fn() } });

    const result = await signInWithGoogle();
    expect(result.success).toBe(false);
    expect(result.error).toContain('Play Services');
  });

  it('returns actionable error when EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    setSupabaseClient({ auth: { signInWithIdToken: jest.fn() } });

    const result = await signInWithGoogle();
    expect(result.success).toBe(false);
    expect(result.error).toContain('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
  });

  it('guards cleanly when running inside Expo Go', async () => {
    (ExpoModule.isRunningInExpoGo as jest.Mock).mockReturnValueOnce(true);
    setSupabaseClient({ auth: { signInWithIdToken: jest.fn() } });

    const result = await signInWithGoogle();
    expect(result.success).toBe(false);
    expect(result.error).toContain('Expo Go');
    expect(GoogleOneTapSignIn.signIn).not.toHaveBeenCalled();
  });

  it('signOut invokes native GoogleOneTapSignIn.signOut best-effort and still signs out of Supabase', async () => {
    (GoogleOneTapSignIn.signOut as jest.Mock).mockRejectedValueOnce(new Error('native error'));
    const mockSupabaseSignOut = jest.fn().mockResolvedValue({ error: null });
    setSupabaseClient({ auth: { signOut: mockSupabaseSignOut } });

    const res = await signOut();

    expect(GoogleOneTapSignIn.signOut).toHaveBeenCalledTimes(1);
    expect(mockSupabaseSignOut).toHaveBeenCalledTimes(1);
    expect(res.error).toBeNull();
  });

  it('keeps PKCE OAuth flow active on Web without invoking native module', async () => {
    (Platform as any).OS = 'web';
    (globalThis as any).window = {
      location: { origin: 'https://peryfi.example', href: 'https://peryfi.example/' },
    };

    const mockSignInWithOAuth = jest.fn().mockResolvedValue({
      data: { url: 'https://example.supabase.co/auth/v1/authorize?provider=google' },
      error: null,
    });

    setSupabaseClient({
      auth: {
        signInWithOAuth: mockSignInWithOAuth,
      },
    });

    const result = await signInWithGoogle();

    expect(result.success).toBe(true);
    expect(mockSignInWithOAuth).toHaveBeenCalledTimes(1);
    expect(GoogleOneTapSignIn.signIn).not.toHaveBeenCalled();
  });
});
