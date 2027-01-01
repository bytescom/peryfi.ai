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
import { ChevronDown, ChevronUp, Cloud, KeyRound, ShieldCheck, Smartphone } from 'lucide-react-native';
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

/** Step 3 — Sign-in and device sync. */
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
  const [showLogin, setShowLogin] = useState(false);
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
          <View
            style={[styles.orbit, showLogin && styles.hiddenOrbit]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <View style={styles.innerOrbit} />
            <Image source={PERYFI_ICON} style={styles.emblemIcon} resizeMode="contain" />
            <View style={[styles.satellite, styles.phone]}>
              <Smartphone size={21} color={Theme.colors.primary} />
            </View>
            <View style={[styles.satellite, styles.cloud]}>
              <Cloud size={23} color={Theme.colors.primary} />
            </View>
            <View style={[styles.satellite, styles.shield]}>
              <ShieldCheck size={22} color={Theme.colors.white} />
            </View>
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Pick up where you left off
          </Text>
          <Text style={styles.subtitle}>
            Sign in with Google to back up your transactions and keep them in sync across devices.
          </Text>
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
                    <View style={styles.googleInner}>
                      {loading ? (
                        <ActivityIndicator size="small" color={Theme.glass.onBrand} />
                      ) : (
                        <View style={styles.googleBadge}>
                          <GoogleIcon size={18} />
                        </View>
                      )}
                      <Text style={styles.googleButtonText}>Continue with Google</Text>
                    </View>
                  </GlassSurface>
                </PressableScale>
              </View>

              {/* Localhost web dev-only test login */}
              {showCredentialsOption ? (
                <View style={styles.credSection}>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel="Localhost test login"
                    accessibilityState={{ expanded: showLogin }}
                    disabled={loading}
                    onPress={() => setShowLogin(!showLogin)}
                    style={styles.testToggle}>
                    <KeyRound size={15} color={Theme.colors.primary} />
                    <Text style={styles.testLabel}>Localhost test login</Text>
                    {showLogin ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </PressableScale>
                  {showLogin ? (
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
                  ) : null}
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
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  orbit: {
    width: 218,
    height: 218,
    borderRadius: 109,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.17),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 30,
  },
  hiddenOrbit: { display: 'none' },
  innerOrbit: {
    position: 'absolute',
    width: 164,
    height: 164,
    borderRadius: 82,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.76),
    backgroundColor: withAlpha(Theme.colors.white, 0.3),
  },
  satellite: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6FCF8',
    boxShadow: '0 6px 16px rgba(17, 59, 38, 0.12)',
  },
  phone: { left: -14, top: 46, transform: [{ rotate: '-12deg' }] },
  cloud: { right: 3, top: 17 },
  shield: { right: 14, bottom: 5, backgroundColor: Theme.colors.primary },
  emblemIcon: { width: 124, height: 124 },
  title: {
    fontFamily: Theme.font.extrabold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.9,
    maxWidth: 280,
    color: Theme.colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 306,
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
    justifyContent: 'center',
  },
  googleInner: {
    position: 'relative',
    zIndex: 1,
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
  testToggle: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  testLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.primary,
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
