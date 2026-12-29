import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Cloud, KeyRound, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme, withAlpha } from '@/constants/theme';
import { Button } from '@/components/common/Button';
import { GoogleIcon } from '@/components/common/GoogleIcon';
import { PressableScale } from '@/components/common/PressableScale';
import { AmbientGlow, GlassSurface } from '@/components/glass';
import { ALLOWED_DEV_TEST_EMAIL, LOCAL_DEV_TEST_PASSWORD } from '@/lib/auth/webGoogleSignIn';
import { ONBOARDING_TOP_BAR_SPACE } from './OnboardingChrome';

const PERYFI_ICON = require('../../../../assets/bg-free-icon.png');
const DEV_EMAIL_STORAGE_KEY = 'peryfi_dev_test_email';
const DEV_PASSWORD_STORAGE_KEY = 'peryfi_dev_test_password';

function readSavedDevCredential(key: string, fallback: string): string {
  if (Platform.OS !== 'web' || typeof __DEV__ === 'undefined' || !__DEV__) {
    return fallback;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(key);
      if (saved && saved.trim()) return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return fallback;
}

function saveDevCredentials(email: string, password: string): void {
  if (Platform.OS !== 'web' || typeof __DEV__ === 'undefined' || !__DEV__) {
    return;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DEV_EMAIL_STORAGE_KEY, email);
      window.localStorage.setItem(DEV_PASSWORD_STORAGE_KEY, password);
    }
  } catch {
    // Ignore storage access errors.
  }
}

interface IntroGoogleSyncStepProps {
  onContinueWithGoogle: () => void;
  onDevCredentialsLogin?: (credentials: {
    email: string;
    password: string;
  }) => Promise<string | null>;
  canUseDevCredentials?: boolean;
  loading?: boolean;
  isCloudConfigured?: boolean;
  replayMode?: boolean;
  onCloseReplay?: () => void;
}

/** Step 3 — Liquid Glass Google Sign-In screen with 2+1 light/dark bento grid. */
export function IntroGoogleSyncStep({
  onContinueWithGoogle,
  onDevCredentialsLogin,
  canUseDevCredentials = false,
  loading = false,
  isCloudConfigured = true,
  replayMode = false,
  onCloseReplay,
}: IntroGoogleSyncStepProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // Web localhost dev-only test account form state (never rendered on Android/iOS, deployed domains, or prod builds)
  const [credEmail, setCredEmail] = useState(() =>
    readSavedDevCredential(DEV_EMAIL_STORAGE_KEY, ALLOWED_DEV_TEST_EMAIL)
  );
  const [credPassword, setCredPassword] = useState(() =>
    readSavedDevCredential(DEV_PASSWORD_STORAGE_KEY, LOCAL_DEV_TEST_PASSWORD)
  );
  const [credError, setCredError] = useState<string | null>(null);

  const showCredentialsOption =
    !replayMode &&
    Platform.OS === 'web' &&
    typeof __DEV__ !== 'undefined' &&
    __DEV__ &&
    Boolean(canUseDevCredentials) &&
    Boolean(onDevCredentialsLogin);

  const handleCredentialsSubmit = async () => {
    if (!onDevCredentialsLogin || loading) return;
    if (!credEmail.trim()) {
      setCredError('Please enter test@peryfi.app.');
      return;
    }
    if (!credPassword.trim()) {
      setCredError('Please enter the password.');
      return;
    }
    setCredError(null);
    const normalizedEmail = credEmail.trim();
    const err = await onDevCredentialsLogin({
      email: normalizedEmail,
      password: credPassword,
    });
    if (err) {
      setCredError(err);
    } else {
      saveDevCredentials(normalizedEmail, credPassword);
    }
  };

  return (
    <View style={styles.root}>
      <AmbientGlow />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + ONBOARDING_TOP_BAR_SPACE + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 12,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.topSection}>
          {/* Emblem rendered cleanly directly over AmbientGlow with NO background card */}
          <Image
            source={PERYFI_ICON}
            style={styles.emblemIcon}
            resizeMode="contain"
            accessibilityLabel="peryfi.ai app icon"
          />

          {/* Headline & subtitle */}
          <Text style={styles.title} accessibilityRole="header">
            Your money, safely synced
          </Text>
          <Text style={styles.subtitle}>
            Sign in with Google to back up your ledger securely and sync across devices.
          </Text>

          {/* Minimal borderless trust lines with tiny inline icons */}
          <View style={styles.featureList}>
            <View style={styles.featureRow}>
              <Smartphone size={15} color={Theme.colors.primary} strokeWidth={2.1} />
              <Text style={styles.featureText}>Local ledger with cloud sync</Text>
            </View>
            <View style={styles.featureRow}>
              <Cloud size={15} color={Theme.colors.primary} strokeWidth={2.1} />
              <Text style={styles.featureText}>Automatic encrypted cloud backup</Text>
            </View>
            <View style={styles.featureRow}>
              <ShieldCheck size={15} color={Theme.colors.primary} strokeWidth={2.1} />
              <Text style={styles.featureText}>Private by design · Zero ads</Text>
            </View>
          </View>
        </View>

        {/* Bottom CTA area inside ScrollView so nothing ever overlaps or clips */}
        <View style={styles.footerColumn}>
          {replayMode ? (
            <Button
              label="Done"
              size="lg"
              fullWidth
              onPress={() => onCloseReplay?.()}
              accessibilityLabel="Finish tour"
            />
          ) : (
            <>
              <View style={styles.googleButtonWrap}>
                <PressableScale
                  onPress={onContinueWithGoogle}
                  disabled={loading}
                  scaleTo={0.98}
                  haptic
                  style={[loading && styles.googleButtonDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel="Continue with Google"
                  accessibilityHint="Signs in with Google for cloud backup and multi-device sync">
                  <GlassSurface
                    tone="brand"
                    depth="regular"
                    mode="backdrop"
                    radius={Theme.radii.full}
                    elevated
                    interactive
                    style={styles.googleButton}>
                    {loading ? (
                      <ActivityIndicator size="small" color={Theme.glass.onBrand} />
                    ) : (
                      <View style={styles.googleBadge}>
                        <GoogleIcon size={18} />
                      </View>
                    )}
                    <Text style={styles.googleButtonText}>Continue with Google</Text>
                  </GlassSurface>
                </PressableScale>
              </View>

              {/* Localhost web dev-only test login */}
              {showCredentialsOption ? (
                <View style={styles.credSection}>
                  <View style={styles.credDividerRow}>
                    <View style={styles.credDividerLine} />
                    <Text style={styles.credDividerText}>OR LOCALHOST TEST LOGIN</Text>
                    <View style={styles.credDividerLine} />
                  </View>

                  <GlassSurface
                    tone="light"
                    depth="thin"
                    mode="static"
                    radius={Theme.radii.lg}
                    style={styles.credCard}>
                    <View style={styles.credInner}>
                      <TextInput
                        style={styles.credInput}
                        placeholder="test@peryfi.app"
                        placeholderTextColor={Theme.colors.placeholder}
                        value={credEmail}
                        onChangeText={(value) => {
                          setCredEmail(value);
                          if (credError) setCredError(null);
                        }}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!loading}
                        accessibilityLabel="Test email"
                      />

                      <TextInput
                        style={styles.credInput}
                        placeholder={isCloudConfigured ? 'Password' : 'Password (peryfi123)'}
                        placeholderTextColor={Theme.colors.placeholder}
                        value={credPassword}
                        onChangeText={(value) => {
                          setCredPassword(value);
                          if (credError) setCredError(null);
                        }}
                        secureTextEntry
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!loading}
                        onSubmitEditing={() => {
                          void handleCredentialsSubmit();
                        }}
                        accessibilityLabel="Password"
                      />

                      {credError ? (
                        <View style={styles.credErrorBox}>
                          <Text style={styles.credErrorText}>{credError}</Text>
                        </View>
                      ) : null}

                      <Button
                        label="Login with Test Account"
                        size="sm"
                        fullWidth
                        loading={loading}
                        icon={
                          <KeyRound
                            size={Theme.icons.size.md - 4}
                            color={Theme.colors.white}
                            strokeWidth={Theme.icons.stroke.strong}
                          />
                        }
                        onPress={() => {
                          void handleCredentialsSubmit();
                        }}
                      />
                    </View>
                  </GlassSurface>
                </View>
              ) : null}

              <Text style={styles.legalText}>
                By continuing, you agree to peryfi.ai&apos;s{' '}
                <Text
                  style={styles.legalLink}
                  accessibilityRole="link"
                  onPress={() => router.push('/terms' as never)}>
                  Terms
                </Text>{' '}
                &{' '}
                <Text
                  style={styles.legalLink}
                  accessibilityRole="link"
                  onPress={() => router.push('/privacy' as never)}>
                  Privacy Policy
                </Text>
              </Text>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    gap: 20,
  },
  topSection: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    paddingTop: 8,
  },
  emblemIcon: {
    width: 64,
    height: 64,
    marginBottom: 12,
  },
  title: {
    fontFamily: Theme.font.extrabold,
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.65,
    color: Theme.colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 14.5,
    lineHeight: 21,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 320,
    marginBottom: 20,
  },
  featureList: {
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  featureText: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textCharcoal,
  },
  footerColumn: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    paddingTop: 4,
  },
  googleButtonWrap: {
    width: '100%',
  },
  googleButton: {
    width: '100%',
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  googleButtonDisabled: {
    opacity: 0.72,
  },
  googleBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Theme.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.glass.onBrand,
    letterSpacing: -0.2,
  },
  credSection: {
    width: '100%',
    marginTop: 16,
    gap: 10,
  },
  credDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  credDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.14),
  },
  credDividerText: {
    fontFamily: Theme.font.bold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: Theme.colors.muted,
  },
  credCard: {
    width: '100%',
    padding: 12,
  },
  credInner: {
    position: 'relative',
    zIndex: 1,
    gap: 8,
  },
  credInput: {
    height: 42,
    backgroundColor: withAlpha(Theme.colors.white, 0.72),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primaryDeep, 0.12),
    borderRadius: Theme.radii.sm,
    paddingHorizontal: 12,
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.text,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : null),
  },
  credErrorBox: {
    backgroundColor: Theme.colors.dangerWash,
    borderRadius: Theme.radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  credErrorText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.dangerInk,
  },
  legalText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    lineHeight: 18,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginTop: 14,
  },
  legalLink: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.primary,
  },
});

export default IntroGoogleSyncStep;
