import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Theme } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { ONBOARDING_STEP_COUNT, OnboardingTopBar } from '../components/OnboardingChrome';
import { IntroWelcomeCover } from '../components/IntroWelcomeCover';
import { IntroFeatureStep } from '../components/IntroFeatureStep';
import { IntroGoogleSyncStep } from '../components/IntroGoogleSyncStep';
import {
  supabase,
  signInWithGoogle,
  signInWithDevTestAccount,
  hasDevTestCredentials,
  syncUserProfile,
  getAuthSession,
} from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';

/** Onboarding before login: Welcome → what you get → Google Sign-In. */
type OnboardingStep = 0 | 1 | 2;

const WELCOME: OnboardingStep = 0;
const FEATURES: OnboardingStep = 1;
const SIGN_IN: OnboardingStep = 2;

function parseStepParam(raw?: string): OnboardingStep {
  if (raw === '1') return FEATURES;
  if (raw === '2') return SIGN_IN;
  return WELCOME;
}

export function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ replay?: string; step?: string }>();
  const isReplay = params.replay === '1';

  const canUseDevCredentials = hasDevTestCredentials();
  const motionAllowed = useMotionAllowed();

  // A signed-out visitor who has test credentials is shown the form they came for.
  // A replay may optionally start at `?step=0|1|2`.
  const [step, setStep] = useState<OnboardingStep>(() =>
    isReplay ? parseStepParam(params.step) : canUseDevCredentials ? SIGN_IN : WELCOME
  );
  const [saving, setSaving] = useState(false);
  const authSubscriptionRef = useRef<{ unsubscribe: () => void } | null>(null);

  useEffect(() => {
    return () => {
      authSubscriptionRef.current?.unsubscribe();
    };
  }, []);

  const closeTour = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)' as never);
  }, [router]);

  const goToStep = useCallback((next: OnboardingStep) => {
    setStep(next);
  }, []);

  const goBack = useCallback(() => {
    if (step === SIGN_IN) {
      setStep(FEATURES);
    } else if (step === FEATURES) {
      setStep(WELCOME);
    } else if (isReplay) {
      closeTour();
    } else {
      router.back();
    }
  }, [step, isReplay, closeTour, router]);

  useEffect(() => {
    const backAction = () => {
      // The very first screen of a first run has nowhere to go back to; leave that to the OS.
      if (step === WELCOME && !isReplay) return false;
      goBack();
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [step, isReplay, goBack]);

  // Directional horizontal glide with soft spring settle. Never animates opacity because
  // every step contains native Liquid Glass surfaces (iOS drops glass permanently if an
  // ancestor fades).
  const stepX = useSharedValue(0);
  const stepScale = useSharedValue(1);
  const previousStep = useRef(step);

  useEffect(() => {
    if (previousStep.current === step) return;
    const direction = step > previousStep.current ? 1 : -1;
    previousStep.current = step;

    if (!motionAllowed) {
      stepX.set(0);
      stepScale.set(1);
      return;
    }

    stepX.set(direction * 36);
    stepScale.set(0.975);
    stepX.set(withSpring(0, Theme.motion.spring.soft));
    stepScale.set(withSpring(1, Theme.motion.spring.soft));

    return () => {
      cancelAnimation(stepX);
      cancelAnimation(stepScale);
    };
  }, [step, motionAllowed, stepScale, stepX]);

  const stepStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: stepX.get() }, { scale: stepScale.get() }],
  }));

  const completeSignIn = async () => {
    await useAuthStore.getState().initializeAuth();
    await syncUserProfile();
    // NavigationAuthGuard in _layout.tsx runs performSync() and routes new users
    // (0 accounts) to /setup once, and returning users straight to /(tabs).
  };

  const handleContinueWithGoogle = async () => {
    if (saving) return;
    setSaving(true);
    try {
      if (!supabase) {
        Alert.alert(
          'Google sign-in unavailable',
          'This version is missing sign-in settings. Please contact support for an updated version.'
        );
        setSaving(false);
        return;
      }

      if (Platform.OS === 'web') {
        const oauthResult = await signInWithGoogle();
        if (!oauthResult.success) {
          Alert.alert(
            'Google Sign-In',
            oauthResult.error || 'Google sign-in could not be completed. Please try again.'
          );
          setSaving(false);
          return;
        }

        const webSession = await getAuthSession();
        if (webSession?.user) {
          await completeSignIn();
        }
        return;
      }

      const authResult = await signInWithGoogle();
      if (!authResult.success) {
        if (!authResult.cancelled) {
          Alert.alert(
            'Google Sign-In',
            authResult.error || 'Google sign-in could not be completed. Please try again.'
          );
        }
        setSaving(false);
        return;
      }

      const session = await getAuthSession();
      if (session?.user) {
        await completeSignIn();
      } else {
        const { data: authListener } = supabase.auth.onAuthStateChange(
          async (_event, newSession) => {
            if (newSession?.user) {
              authListener.subscription.unsubscribe();
              await completeSignIn();
            }
          }
        );
        authSubscriptionRef.current = authListener.subscription;
      }
    } catch (err: unknown) {
      Alert.alert(
        'Could not complete sign-in',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDevCredentialsLogin = async (credentials: {
    email: string;
    password: string;
  }): Promise<string | null> => {
    if (saving) return null;
    setSaving(true);
    try {
      const authResult = await signInWithDevTestAccount(credentials);
      if (!authResult.success) {
        return authResult.error || 'Could not sign in with test account.';
      }

      if (supabase && !authResult.localFallback) {
        await completeSignIn();
      } else {
        useAuthStore.getState().signInLocalDevSession(credentials.email.trim().toLowerCase());
      }
      return null;
    } catch (err: unknown) {
      return err instanceof Error ? err.message : 'Credentials login failed.';
    } finally {
      setSaving(false);
    }
  };

  // Skip is offered until sign-in on first run; in replay mode Close is offered on steps 2 & 3
  // (step 1 already shows a "Close tour" link below the CTA).
  const showTopAction = isReplay ? step !== WELCOME : step !== SIGN_IN;

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.stepWrap, stepStyle]}>
        {step === WELCOME ? (
          <IntroWelcomeCover
            replayMode={isReplay}
            onStart={() => goToStep(FEATURES)}
            onSkip={closeTour}
          />
        ) : step === FEATURES ? (
          <IntroFeatureStep onComplete={() => goToStep(SIGN_IN)} />
        ) : (
          <KeyboardAvoidingView
            style={styles.keyboardAvoid}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <IntroGoogleSyncStep
              loading={saving}
              isCloudConfigured={Boolean(supabase)}
              onContinueWithGoogle={handleContinueWithGoogle}
              canUseDevCredentials={canUseDevCredentials}
              onDevCredentialsLogin={handleDevCredentialsLogin}
              replayMode={isReplay}
              onCloseReplay={closeTour}
            />
          </KeyboardAvoidingView>
        )}
      </Animated.View>

      <OnboardingTopBar
        step={step}
        total={ONBOARDING_STEP_COUNT}
        top={insets.top + 8}
        onBack={step !== WELCOME || isReplay ? goBack : undefined}
        actionLabel={showTopAction ? (isReplay ? 'Close' : 'Skip') : undefined}
        actionAccessibilityLabel={isReplay ? 'Close tour' : 'Skip intro'}
        onAction={isReplay ? closeTour : () => goToStep(SIGN_IN)}
        disabled={saving}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    overflow: 'hidden',
  },
  stepWrap: {
    flex: 1,
  },
  keyboardAvoid: {
    flex: 1,
  },
});

export default OnboardingScreen;
