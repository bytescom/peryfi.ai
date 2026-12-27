import { resolveLockState } from '@/lib/security/appLock';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { Theme, withAlpha } from '../constants/theme';
import { getPreferences } from '../db/queries/preferences';

/**
 * `initialLocked` lets the root layout resolve the lock state while the splash
 * screen is still up. Without it the gate starts in 'checking' and paints an
 * opaque cover over the already-mounted app for a frame or two — visually
 * identical to a blank screen. Passing a known value removes that frame.
 */
export function AppLockGate({
  children,
  initialLocked,
}: {
  children: ReactNode;
  initialLocked?: boolean;
}) {
  const [phase, setPhase] = useState<'checking' | 'open' | 'locked'>(() => {
    if (initialLocked === undefined) return 'checking';
    return initialLocked ? 'locked' : 'open';
  });
  // Read through a ref so the mount effect does not need `initialLocked` in its
  // dependency list (re-subscribing AppState on that change has no benefit).
  const initialLockedRef = useRef(initialLocked);
  const unlock = useCallback(() => setPhase('open'), []);

  useEffect(() => {
    let live = true;
    // The root layout resolves the lock state before it mounts this gate, so the
    // "unknown" path is only a safety net for other call sites. resolveLockState never
    // rejects: it fails closed ('locked') when secure storage or DB cannot be read.
    if (initialLockedRef.current === undefined) {
      void resolveLockState().then((state) => {
        if (live) setPhase(state);
      });
    }

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        backgroundAt = Date.now();
        return;
      }
      if (state !== 'active' || backgroundAt == null) return;
      const elapsed = Date.now() - backgroundAt;
      backgroundAt = null;
      void (async () => {
        // Fail closed: a security error must not silently unlock on resume.
        if ((await resolveLockState()) !== 'locked') return;
        const prefs = await getPreferences();
        if (elapsed >= prefs.autoLockSeconds * 1000) setPhase('locked');
      })();
    });

    return () => {
      live = false;
      sub.remove();
    };
  }, []);

  const locked = phase === 'locked';
  const checking = phase === 'checking';
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        accessibilityElementsHidden={locked || checking}
        importantForAccessibility={locked || checking ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {checking ? <View style={styles.cover} /> : null}
      {locked ? (
        <View style={styles.cover}>
          <LockScreen onUnlock={unlock} />
        </View>
      ) : null}
    </View>
  );
}

let backgroundAt: number | null = null;

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const authenticate = useCallback(async () => {
    if (Platform.OS === 'web') {
      onUnlock();
      return;
    }

    try {
      setIsAuthenticating(true);
      setError(null);
      const Local = await import('expo-local-authentication');
      const result = await Local.authenticateAsync({
        promptMessage: 'Unlock peryfi.ai',
        fallbackLabel: 'Use Device Passcode',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });

      if (result.success) {
        onUnlock();
      } else if (
        result.error &&
        result.error !== 'user_cancel' &&
        result.error !== 'app_cancel' &&
        result.error !== 'system_cancel'
      ) {
        setError('Authentication failed. Tap below to try again.');
      }
    } catch {
      setError('Unable to authenticate. Tap below to try again.');
    } finally {
      setIsAuthenticating(false);
    }
  }, [onUnlock]);

  useEffect(() => {
    let live = true;
    void (async () => {
      if (Platform.OS === 'web') return;
      if (live) {
        await authenticate();
      }
    })();
    return () => {
      live = false;
    };
  }, [authenticate]);

  return (
    <View style={styles.lockContainer}>
      <View style={styles.contentCard}>
        <View style={styles.shieldBadge}>
          <ShieldCheck size={42} color={Theme.colors.primary} strokeWidth={2.2} />
        </View>
        <Text style={styles.lockTitle}>peryfi.ai is Locked</Text>
        <Text style={styles.lockSubtitle}>
          Secure access using the same PIN, password, fingerprint, or face unlock you use on your phone.
        </Text>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.unlockButton, isAuthenticating && styles.buttonDisabled]}
          activeOpacity={0.8}
          disabled={isAuthenticating}
          onPress={authenticate}
          accessibilityRole="button"
          accessibilityLabel="Unlock peryfi.ai with device security">
          <ShieldCheck size={20} color={Theme.colors.white} strokeWidth={2.2} />
          <Text style={styles.unlockButtonText}>
            {isAuthenticating ? 'Authenticating...' : 'Unlock Now'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Theme.colors.background,
    zIndex: 9999,
  },
  lockContainer: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  contentCard: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderRadius: 24,
    paddingHorizontal: 28,
    paddingVertical: 36,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    boxShadow: `0px 4px 16px ${withAlpha('#000', 0.06)}`,
  },
  shieldBadge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  lockTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  lockSubtitle: {
    fontFamily: Theme.font.regular,
    fontSize: 14,
    color: Theme.colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  errorText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.danger,
    textAlign: 'center',
    marginBottom: 16,
  },
  unlockButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: Theme.colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 100,
    width: '100%',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  unlockButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.white,
  },
});
