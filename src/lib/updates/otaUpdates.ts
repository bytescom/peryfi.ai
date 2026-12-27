import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { captureError } from '@/lib/logging/sentry';

export interface OtaUpdateStatus {
  isAvailable: boolean;
  isChecking: boolean;
  isDownloaded: boolean;
  manifest?: Record<string, unknown>;
}

/**
 * Checks for over-the-air (OTA) updates on standalone iOS/Android builds.
 * Allows shipping emergency bug fixes in minutes without waiting for App Store / Play Store review.
 */
export async function checkForAppUpdates(): Promise<{ hasUpdate: boolean; reloaded: boolean }> {
  // OTA updates only apply to standalone native builds, not Web or Expo Go
  if (Platform.OS === 'web' || isRunningInExpoGo()) {
    return { hasUpdate: false, reloaded: false };
  }

  let Updates: any = null;
  try {
    // Dynamic require avoids compiler errors if expo-updates native module is not linked
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Updates = require('expo-updates');
  } catch {
    return { hasUpdate: false, reloaded: false };
  }

  if (!Updates || !Updates.isEnabled) {
    return { hasUpdate: false, reloaded: false };
  }

  try {
    const check = await Updates.checkForUpdateAsync();
    if (check.isAvailable) {
      const fetchResult = await Updates.fetchUpdateAsync();
      if (fetchResult.isNew) {
        // Reload silently or on next cold start
        return { hasUpdate: true, reloaded: false };
      }
    }
  } catch (err: any) {
    // Network failures during OTA checks are completely normal and should never block the user
    captureError(err, { stage: 'ota_check_background' });
  }

  return { hasUpdate: false, reloaded: false };
}
