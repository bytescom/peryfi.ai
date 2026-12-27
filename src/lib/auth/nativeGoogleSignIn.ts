import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import { randomBytes, toHex } from '../../utils/bytes';
import { sha256Text } from '../../utils/sha256';

export type NativeGoogleSignInResult =
  | { status: 'success'; idToken: string; rawNonce: string }
  | { status: 'cancelled' }
  | { status: 'error'; error: string };

type NitroGoogleSignInModule = typeof import('react-native-nitro-google-signin');

/**
 * Generates a cryptographically random nonce and its SHA-256 hex digest.
 * Google embeds `hashedNonce` in the ID token `nonce` claim; Supabase
 * hashes `rawNonce` with SHA-256 and verifies they match.
 */
export function generateNoncePair(): { rawNonce: string; hashedNonce: string } {
  const rawNonce = toHex(randomBytes(32));
  const hashedNonce = toHex(sha256Text(rawNonce));
  return { rawNonce, hashedNonce };
}

function getNitroGoogleSignInModule(): NitroGoogleSignInModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-nitro-google-signin') as NitroGoogleSignInModule;
  } catch {
    return null;
  }
}

function isCancelError(error: unknown, mod: NitroGoogleSignInModule): boolean {
  if (mod.isErrorWithCode(error) && error.code === mod.statusCodes.SIGN_IN_CANCELLED) {
    return true;
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return msg.includes('cancel') || msg.includes('dismiss') || msg.includes('interrupted');
}

function mapNativeSignInError(error: unknown, mod: NitroGoogleSignInModule): string {
  if (mod.isErrorWithCode(error)) {
    switch (error.code) {
      case mod.statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
        return 'Google Play Services is missing or outdated. Please update it and try again.';
      case mod.statusCodes.DEVELOPER_ERROR:
        return 'Google Sign-In configuration error. Verify Android package name, SHA-1, and Web Client ID.';
      case mod.statusCodes.IN_PROGRESS:
        return 'Google Sign-In is already in progress. Please wait and try again.';
      default:
        return error.message || 'Google sign-in could not be completed.';
    }
  }
  return error instanceof Error && error.message
    ? error.message
    : 'Google sign-in could not be completed. Please try again.';
}

/**
 * Runs native Google Sign-In on Android (Credential Manager) / iOS (GoogleSignIn SDK)
 * and returns `{ idToken, rawNonce }` for `supabase.auth.signInWithIdToken`.
 */
export async function signInWithNativeGoogle(): Promise<NativeGoogleSignInResult> {
  if (Platform.OS === 'web') {
    return {
      status: 'error',
      error: 'Native Google Sign-In is only available on Android and iOS.',
    };
  }

  if (isRunningInExpoGo()) {
    return {
      status: 'error',
      error:
        'Google Sign-In requires a development or release build and is not supported in Expo Go.',
    };
  }

  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? '';
  if (!webClientId) {
    return {
      status: 'error',
      error: 'Google Sign-In is not configured (missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID).',
    };
  }
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;

  const mod = getNitroGoogleSignInModule();
  if (!mod?.GoogleOneTapSignIn) {
    return {
      status: 'error',
      error: 'Native Google Sign-In module is unavailable in this build.',
    };
  }

  const { GoogleOneTapSignIn } = mod;
  const { rawNonce, hashedNonce } = generateNoncePair();

  try {
    GoogleOneTapSignIn.configure({
      webClientId,
      ...(iosClientId ? { iosClientId } : {}),
      nonce: hashedNonce,
    });

    await GoogleOneTapSignIn.checkPlayServices();

    let response = await GoogleOneTapSignIn.signIn();
    if (mod.isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.createAccount();
    }
    if (mod.isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.presentExplicitSignIn();
    }

    if (mod.isCancelledResponse(response)) {
      return { status: 'cancelled' };
    }

    if (mod.isSuccessResponse(response)) {
      const idToken = response.data.idToken?.trim();
      if (!idToken) {
        return {
          status: 'error',
          error: 'Google Sign-In did not return a valid ID token.',
        };
      }
      return { status: 'success', idToken, rawNonce };
    }

    return {
      status: 'error',
      error:
        'No Google account was selected or found on this device. Please add a Google account and try again.',
    };
  } catch (error) {
    if (isCancelError(error, mod)) {
      return { status: 'cancelled' };
    }
    return {
      status: 'error',
      error: mapNativeSignInError(error, mod),
    };
  }
}

/**
 * Best-effort native Google Sign-In session sign-out so subsequent logins allow
 * selecting another account cleanly. Never throws and never touches local SQLite data.
 */
export async function signOutNativeGoogle(): Promise<void> {
  if (Platform.OS === 'web' || isRunningInExpoGo()) return;
  const mod = getNitroGoogleSignInModule();
  if (!mod?.GoogleOneTapSignIn) return;
  try {
    await mod.GoogleOneTapSignIn.signOut();
  } catch {
    // Non-fatal: Supabase and local session sign-out must still complete.
  }
}
