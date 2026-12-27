import { useCallback, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Shield, ShieldCheck, Vibrate } from 'lucide-react-native';
import { ChoiceRow, SettingsGroup, SettingsPage, SettingsToggle } from '../components';
import { getPreferences, setPreference, type Preferences } from '@/db/queries/preferences';
import { applyScreenshotBlock } from '@/lib/security/screenCapture';
import { setAppLockEnabled } from '@/lib/security/appLock';

const LOCK_OPTIONS = [
  { label: 'Immediately', value: '0' },
  { label: 'After 1 min', value: '60' },
  { label: 'After 5 mins', value: '300' },
];

export function GeneralSettingsScreen() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [shieldLoading, setShieldLoading] = useState(false);

  const reload = useCallback(() => {
    getPreferences().then(setPrefs).catch(() => {});
  }, []);

  useFocusEffect(reload);

  const save = async (key: string, value: string) => {
    const next = await setPreference(key, value);
    setPrefs(next);
  };

  const handleToggleShield = async (next: boolean) => {
    if (shieldLoading) return;
    setShieldLoading(true);

    try {
      if (Platform.OS !== 'web') {
        const Local = await import('expo-local-authentication');

        if (next) {
          const enrolledLevel = await Local.getEnrolledLevelAsync();
          if (enrolledLevel === Local.SecurityLevel.NONE) {
            Alert.alert(
              'No Screen Lock Found',
              "Please set up a PIN, pattern, password, or fingerprint in your phone's system settings to enable peryfi.ai Security Shield."
            );
            return;
          }

          const result = await Local.authenticateAsync({
            promptMessage: 'Confirm screen lock to enable peryfi.ai Security Shield',
            fallbackLabel: 'Use Device PIN / Pattern',
            disableDeviceFallback: false,
          });

          if (!result.success) {
            return;
          }
        } else {
          const result = await Local.authenticateAsync({
            promptMessage: 'Authenticate to disable peryfi.ai Security Shield',
            fallbackLabel: 'Use Device PIN / Pattern',
            disableDeviceFallback: false,
          });

          if (!result.success) {
            return;
          }
        }
      }

      await setAppLockEnabled(next);
      await save('app_lock_enabled', next ? '1' : '0');
    } catch (err: any) {
      Alert.alert('Security Shield', err?.message || 'Unable to update security settings.');
    } finally {
      setShieldLoading(false);
    }
  };

  return (
    <SettingsPage title="Security & App Lock">
      <SettingsGroup title="APP SECURITY">
        <SettingsToggle
          icon={ShieldCheck}
          label="peryfi.ai Security Shield"
          detail="Secure access to peryfi.ai by using the same PIN/Password/fingerprint/face unlock you use on your phone"
          value={Boolean(prefs?.appLock || prefs?.biometricUnlock)}
          disabled={shieldLoading}
          onValueChange={handleToggleShield}
        />
      </SettingsGroup>

      <SettingsGroup title="PRIVACY & HARDWARE">
        <SettingsToggle
          icon={Shield}
          label="Block screenshots"
          detail="Hides the screen from capture and the app switcher"
          value={Boolean(prefs?.screenshotBlock)}
          onValueChange={async (next) => {
            await save('screenshot_block', next ? '1' : '0');
            await applyScreenshotBlock(next);
          }}
        />
        <SettingsToggle
          icon={Vibrate}
          label="Haptic feedback"
          detail="A light tap when you change a setting"
          value={prefs?.hapticFeedback ?? true}
          onValueChange={async (next) => {
            await save('haptic_feedback', next ? '1' : '0');
            if (next && Platform.OS !== 'web') {
              const Haptics = await import('expo-haptics');
              await Haptics.selectionAsync();
            }
          }}
        />
      </SettingsGroup>

      <SettingsGroup title="AUTO-LOCK DURATION">
        <ChoiceRow
          options={LOCK_OPTIONS}
          value={String(prefs?.autoLockSeconds ?? 0)}
          onChange={(value) => {
            save('auto_lock_seconds', value).catch(() => {});
          }}
        />
      </SettingsGroup>
    </SettingsPage>
  );
}
