import { vaultGet, vaultSet } from '@/lib/security/vault';

const ONBOARDING_KEY = 'peryfi_onboarding_completed_v1';
const LEGACY_ONBOARDING_KEY = 'fiscally_onboarding_completed_v1';
const USER_SETUP_KEY_PREFIX = 'peryfi_user_setup_completed_v1_';

/**
 * Checks whether onboarding has been completed on this device.
 * Uses localStorage on Web and expo-secure-store on Native via unified vault.
 */
export async function isOnboardingCompleted(): Promise<boolean> {
  try {
    const val = (await vaultGet(ONBOARDING_KEY)) ?? (await vaultGet(LEGACY_ONBOARDING_KEY));
    return val === '1' || val === 'true';
  } catch (err) {
    console.warn('Error reading onboarding completed flag:', err);
    return false;
  }
}

/**
 * Persists the onboarding completion status on this device.
 */
export async function setOnboardingCompleted(completed: boolean): Promise<void> {
  try {
    await vaultSet(ONBOARDING_KEY, completed ? '1' : '0');
  } catch (err) {
    console.warn('Error writing onboarding completed flag:', err);
  }
}

function userSetupKey(userId: string): string {
  return `${USER_SETUP_KEY_PREFIX}${userId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

/**
 * Checks whether the one-time post-login setup form has already been completed
 * (or skipped) for a specific authenticated user on this device.
 */
export async function isUserSetupCompleted(userId: string): Promise<boolean> {
  if (!userId) return false;
  try {
    const val = await vaultGet(userSetupKey(userId));
    return val === '1' || val === 'true';
  } catch (err) {
    console.warn('Error reading user setup flag:', err);
    return false;
  }
}

/**
 * Marks the one-time post-login setup form as completed (or reset) for a user.
 */
export async function setUserSetupCompleted(userId: string, completed: boolean): Promise<void> {
  if (!userId) return;
  try {
    await vaultSet(userSetupKey(userId), completed ? '1' : '0');
    if (completed) {
      await setOnboardingCompleted(true);
    }
  } catch (err) {
    console.warn('Error writing user setup flag:', err);
  }
}
