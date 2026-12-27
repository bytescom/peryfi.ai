import * as Sentry from '@sentry/react-native';
import '@/lib/cryptoPolyfill';
import { isRunningInExpoGo } from 'expo';
import { syncReminders } from '@/lib/notifications/reminders';
import { resolveLockState } from '@/lib/security/appLock';
import { applyScreenshotBlock } from '@/lib/security/screenCapture';
import {
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    useFonts,
} from '@expo-google-fonts/manrope';
import { router, Stack, useGlobalSearchParams, useNavigationContainerRef, useRouter, useSegments } from 'expo-router';
import * as Linking from 'expo-linking';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, LogBox, Platform, StatusBar, StyleSheet, View } from 'react-native';
import Toast from 'react-native-toast-message';
import { hasPendingWebOAuthCallback, setSessionFromUrl } from '../lib/supabase';
import { useAuthStore } from '../stores/authStore';
import { AppLockGate } from '../components/AppLock';
import { AppErrorBoundary, RouteErrorFallback } from '../components/ErrorBoundary';
import { GlobalPopupModal } from '../components/GlobalPopupModal';
import { StartupRecoveryScreen } from '../components/StartupRecoveryScreen';
import { peryfiToastConfig } from '../components/ToastConfig';
import { GlassProvider } from '../components/glass/GlassProvider';
import { useMotionAllowed } from '../components/motion/useMotionAllowed';
import { Theme, withAlpha } from '../constants/theme';
import { AIChatSheet, VoiceAgentOverlay } from '@/features/ai';
import { purgeExpiredTombstones } from '../db/cleanup';
import { initDatabase } from '../db/client';
import { getPreferences } from '../db/queries/preferences';
import { materializeDueRules } from '../db/queries/recurringRules';
import { getSetting, setSetting } from '../db/queries/settings';
import '../global.css';
import { useFinanceStore } from '../stores/useFinanceStore';
import { recordActivity, recordActivityOncePerDay } from '../utils/activityLog';
import { installAlertShim } from '../utils/alertShim';
import { setAnimationsEnabled } from '../utils/motion';
import { installGlobalErrorHandler } from '../lib/logging/globalErrorHandler';
import { sentryBeforeSend, sentryBeforeBreadcrumb } from '../lib/logging/sentryRedaction';

import { performSync } from '../utils/syncManager';
import { isUserSetupCompleted, setUserSetupCompleted } from '../utils/onboardingStorage';

/**
 * Expo Router SDK 58: `anchor` declares the stack's initial route (deep links to sibling
 * routes keep `index` beneath them). Replaces the removed `<Stack initialRouteName>` prop.
 */
export const unstable_settings = {
  anchor: 'index',
};

// Layer 3: Catch-all for unhandled background tasks and promise rejections
if (Platform.OS === 'web') {
  if (__DEV__ && typeof window !== 'undefined') {
    (window as any).__financeStore = useFinanceStore;
    (window as any).__performSync = performSync;
  }
}

installGlobalErrorHandler();

// Intercept all Alert.alert calls across mobile and web with unified ActionModal design
installAlertShim();

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * Runs the retention sweep off the startup path. `setTimeout` keeps it off the first frame, and
 * failures are swallowed because housekeeping must never block the app.
 */
function runDeferredMaintenance() {
  setTimeout(() => {
    try {
      purgeExpiredTombstones();
    } catch {
      // Never surfaced: retention is best-effort.
    }
  }, 0);
}

LogBox.ignoreLogs([
  "Can't perform a React state update on a component that hasn't mounted yet",
]);

// Sentry Crash Reporting and Performance Monitoring
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;

/**
 * `@sentry/react-native` 7.11 does not ship `expoRouterIntegration` yet, so Expo Router screens
 * are traced through the React Navigation integration instead. Created once at module scope so the
 * ref captured inside `RootLayout` lands on the same instance `Sentry.init` registered.
 */
const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: !isRunningInExpoGo(),
});

Sentry.init({
  // An empty DSN would leave the SDK "enabled" with nowhere to send events, so gate on the DSN.
  dsn: SENTRY_DSN || undefined,
  enabled: Boolean(SENTRY_DSN) && !isRunningInExpoGo(),
  sendDefaultPii: false,
  // Docs recommend lowering the production rate; full sampling stays on for local development.
  tracesSampleRate: __DEV__ ? 1.0 : 0.2,
  enableNativeFramesTracking: !isRunningInExpoGo(),
  integrations: [navigationIntegration],
  beforeSend: sentryBeforeSend,
  beforeBreadcrumb: sentryBeforeBreadcrumb,
});

/**
 * Route-level recovery for the whole stack. `AppErrorBoundary` stays as the outer net for
 * failures inside the root layout itself, while this catches anything thrown by a child route so
 * the rest of the app keeps running and the failed screen alone can be retried.
 */
export const ErrorBoundary = RouteErrorFallback;

/**
 * Centralized navigation and route protection guard.
 * Ensures unauthenticated users cannot enter protected financial screens.
 */
function NavigationAuthGuard({ children }: { children: React.ReactNode }) {
  const segments = useSegments();
  const currentSegment = segments[0] as string | undefined;
  const globalParams = useGlobalSearchParams<{ replay?: string }>();
  const isOnboardingReplay = currentSegment === 'onboarding' && globalParams.replay === '1';
  const router = useRouter();
  const { status, isInitialized, user } = useAuthStore();
  const checkedSetupForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isInitialized) return;

    const isPublicRoute =
      !currentSegment ||
      currentSegment === 'index' ||
      currentSegment === 'onboarding' ||
      currentSegment === 'privacy' ||
      currentSegment === 'terms' ||
      currentSegment === 'delete-account';

    if (status === 'unauthenticated' || status === 'error') {
      checkedSetupForUserRef.current = null;
      if (!isPublicRoute) {
        router.replace('/onboarding' as never);
      }
      return;
    }

    if (status === 'authenticated') {
      if (isOnboardingReplay) {
        return;
      }

      if (currentSegment === 'index' || !currentSegment) {
        router.replace('/(tabs)' as never);
        return;
      }

      const userId = user?.id ?? '';
      const shouldCheckSetup =
        currentSegment === 'onboarding' ||
        (currentSegment === '(tabs)' && Boolean(userId) && checkedSetupForUserRef.current !== userId);

      if (shouldCheckSetup) {
        let cancelled = false;

        void (async () => {
          try {
            // 1. Returning user on this device or already has local accounts -> stay on / go to Dashboard.
            if (userId && (await isUserSetupCompleted(userId))) {
              checkedSetupForUserRef.current = userId;
              if (!cancelled && currentSegment === 'onboarding') {
                router.replace('/(tabs)' as never);
              }
              return;
            }
            if (useFinanceStore.getState().accounts.length > 0) {
              if (userId) {
                await setUserSetupCompleted(userId, true);
                checkedSetupForUserRef.current = userId;
              }
              if (!cancelled && currentSegment === 'onboarding') {
                router.replace('/(tabs)' as never);
              }
              return;
            }

            // 2. Pull cloud data once before deciding so returning users on a fresh device
            //    or browser never see the first-time setup form.
            await performSync().catch(() => {});
            await useFinanceStore.getState().loadData();
            if (cancelled) return;

            if (userId) checkedSetupForUserRef.current = userId;

            if (useFinanceStore.getState().accounts.length > 0) {
              if (userId) await setUserSetupCompleted(userId, true);
              if (currentSegment === 'onboarding') {
                router.replace('/(tabs)' as never);
              }
            } else {
              // 3. Brand-new user (0 accounts, never completed setup) -> show setup form once.
              router.replace('/setup' as never);
            }
          } catch {
            if (userId) checkedSetupForUserRef.current = userId;
            if (!cancelled && currentSegment === 'onboarding') {
              router.replace('/(tabs)' as never);
            }
          }
        })();

        return () => {
          cancelled = true;
        };
      }
    }
  }, [status, isInitialized, user?.id, currentSegment, isOnboardingReplay, router]);

  return <>{children}</>;
}

function RootLayout() {
  const navigationContainerRef = useNavigationContainerRef();
  const motionAllowed = useMotionAllowed();
  const [isReady, setIsReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Resolved before the first frame so the lock gate never has to paint a
  // "checking" cover over the app.
  const [initialLocked, setInitialLocked] = useState<boolean | undefined>(undefined);
  const pendingAuthToastRef = useRef<string | null>(null);
  const loadData = useFinanceStore((state) => state.loadData);
  const [fontsLoaded] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  useEffect(() => {
    let cancelled = false;
    async function setup() {
      setIsReady(false);
      setInitError(null);
      setInitialLocked(undefined);
      try {
        // Open the database first: resolveLockState reads the local `pin_enabled` marker from the
        // settings table, and fails closed (locked) on any secure-storage error instead of
        // unlocking the app. The gate only mounts after `isReady`, so this adds no 'checking' frame.
        await initDatabase();

        // Let `@supabase/supabase-js` (`detectSessionInUrl: true` on web) exchange `?code=` or
        // `#access_token=` cleanly during client initialization; surface any OAuth `error=` param
        // as a toast and clean leftover OAuth query/hash params after `initializeAuth()`.
        if (
          Platform.OS === 'web' &&
          typeof window !== 'undefined' &&
          (window.location.search.includes('error=') || window.location.hash.includes('error='))
        ) {
          const errorResult = await setSessionFromUrl(window.location.href);
          if (window.history?.replaceState) {
            window.history.replaceState(null, '', window.location.pathname);
          }
          if (errorResult.handled && !errorResult.success && !cancelled) {
            pendingAuthToastRef.current =
              errorResult.error || 'The authentication callback could not be completed. Please try again.';
          }
        }

        await useAuthStore.getState().initializeAuth();

        if (
          Platform.OS === 'web' &&
          typeof window !== 'undefined' &&
          hasPendingWebOAuthCallback() &&
          window.history?.replaceState
        ) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        const lockState = await resolveLockState();
        if (!cancelled) setInitialLocked(lockState === 'locked');
        const posted = await materializeDueRules();
        await loadData();
        // Only seed the theme when the key is missing. Writing 'light' on every
        // boot clobbered the user's stored choice and made the app look like it
        // had reset itself on each launch.
        const storedTheme = await getSetting('theme');
        if (storedTheme == null) await setSetting('theme', 'light');
        const prefs = await getPreferences();
        setAnimationsEnabled(prefs.animations);
        await applyScreenshotBlock(prefs.screenshotBlock);
        void syncReminders();
        if (posted > 0) recordActivity('Posted due rules', `${posted} transaction${posted === 1 ? '' : 's'}`);
        recordActivityOncePerDay('opened_app', 'Opened peryfi.ai', 'Started this session');
        // Housekeeping runs after the first frame data is ready so a slow purge can never
        // delay startup; it only removes tombstones that are already past retention.
        void runDeferredMaintenance();
        if (!cancelled) setIsReady(true);
      } catch (err: any) {
        console.error('Database initialization error:', err);
        if (!cancelled) setInitError(err?.message || 'Failed to initialize database');
      }
    }
    setup();
    return () => {
      cancelled = true;
    };
  }, [loadData, attempt]);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'peryfi.ai: Budget & Expense Tracker';
    }
  }, []);

  useEffect(() => {
    if (isReady && fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isReady, fontsLoaded]);

  // Expo Router owns the root NavigationContainer, so the tracing integration only starts
  // collecting route transactions once it is handed the container's ref.
  useEffect(() => {
    navigationIntegration.registerNavigationContainer(navigationContainerRef);
  }, [navigationContainerRef]);

  // Handle incoming OAuth deep links and callbacks (e.g. Google Sign-In).
  // Gated on readiness: failure toasts go through the global <Toast>, which mounts
  // with the app content — firing earlier would silently drop the notice.
  useEffect(() => {
    if (!isReady || !fontsLoaded) return;

    if (pendingAuthToastRef.current) {
      Toast.show({
        type: 'error',
        text1: 'Google Sign-In Failed',
        text2: pendingAuthToastRef.current,
      });
      pendingAuthToastRef.current = null;
    }

    async function handleAuthRedirect(url: string | null) {
      if (!url) return;
      const isAuthCallback =
        url.includes('access_token=') || url.includes('code=') || url.includes('error=');
      if (!isAuthCallback) return;

      console.log('[Auth] Deep link callback received:', {
        hasCode: url.includes('code='),
        hasToken: url.includes('access_token='),
        hasError: url.includes('error='),
      });

      const result = await setSessionFromUrl(url);
      if (result.success) {
        if (
          Platform.OS === 'web' &&
          typeof window !== 'undefined' &&
          window.history?.replaceState
        ) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        await useAuthStore.getState().initializeAuth();
        router.replace('/(tabs)' as never);
      }
      if (result.handled && !result.success) {
        Toast.show({
          type: 'error',
          text1: 'Google Sign-In Failed',
          text2: result.error || 'The authentication callback could not be completed. Please try again.',
        });
      }
    }

    if (Platform.OS !== 'web') {
      Linking.getInitialURL().then(handleAuthRedirect).catch(() => {});
    }

    const sub = Linking.addEventListener('url', (event) => {
      if (Platform.OS === 'web') return;
      void handleAuthRedirect(event.url);
    });

    return () => sub.remove();
  }, [isReady, fontsLoaded]);

  if (initError) {
    return (
      <StartupRecoveryScreen
        error={initError}
        attempts={attempt + 1}
        onRetry={() => setAttempt((value) => value + 1)}
        onSafeMode={async () => {
          try {
            await initDatabase();
            await loadData();
            setIsReady(true);
            setInitError(null);
          } catch {
            setAttempt((v) => v + 1);
          }
        }}
      />
    );
  }

  if (!isReady || !fontsLoaded) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Theme.colors.primary} />
      </View>
    );
  }

  const content = (
    <View style={styles.appContainer}>
      {/* RN 0.88 removed StatusBar's `backgroundColor`/`translucent` JS props; the Android
          equivalents are applied natively from app.json `androidStatusBar` at prebuild. */}
      <StatusBar barStyle="dark-content" />
      {/* Every frosted surface samples the backdrop from this one blur target. Popups and
          toasts stay outside it so they render crisp above the glass. */}
      <GlassProvider>
      <AppLockGate initialLocked={initialLocked}>
      <NavigationAuthGuard>
      {/* `initialRouteName` was removed from the Stack props in expo-router SDK 58; the anchor
          is now declared via `unstable_settings` below. */}
      <Stack
        screenOptions={{
          headerShown: false,
          // One deliberate transition instead of three platform defaults. Web has none at
          // all by default, which read as a hard cut.
          animation: motionAllowed ? 'slide_from_right' : 'fade',
          fullScreenGestureEnabled: true,
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="setup" options={{ headerShown: false }} />
        <Stack.Screen name="profile" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="ai"
          options={{
            headerShown: false,
            animation: motionAllowed ? 'slide_from_bottom' : 'fade',
          }}
        />
        <Stack.Screen
          name="transactions/new"
          options={{
            presentation: 'modal',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="transactions/edit/[id]"
          options={{
            presentation: 'modal',
            headerShown: true,
            headerTitle: 'Edit Transaction',
            headerStyle: { backgroundColor: Theme.colors.background },
            headerShadowVisible: false,
          }}
        />
      </Stack>
      <AIChatSheet />
      <VoiceAgentOverlay />
      </NavigationAuthGuard>
      </AppLockGate>
      </GlassProvider>
      <GlobalPopupModal />
      <Toast config={peryfiToastConfig} />
    </View>
  );

  const framed = (
    <AppErrorBoundary>
      {content}
    </AppErrorBoundary>
  );

  // If viewed on desktop web browser, center in a clean mobile frame
  if (Platform.OS === 'web') {
    return (
      <View style={styles.webBackdrop}>
        <View style={styles.webMobileFrame}>{framed}</View>
      </View>
    );
  }

  return framed;
}

export default Sentry.wrap(RootLayout);

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appContainer: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  webBackdrop: {
    flex: 1,
    backgroundColor: '#0D1410', // Deep luxury studio obsidian stage
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  webMobileFrame: {
    width: '100%',
    maxWidth: 430, // Authentic mobile width
    height: '100%',
    maxHeight: 900,
    backgroundColor: Theme.colors.background,
    overflow: 'hidden',
    borderRadius: 38,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.15),
    ...Theme.shadowStyles.popover,
    elevation: 12,
  },
});
