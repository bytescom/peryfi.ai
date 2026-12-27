import NetInfo, {
  type NetInfoState,
  type NetInfoSubscription,
} from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

export interface NetworkStatus {
  isConnected: boolean;
  isInternetReachable: boolean | null;
  isOnline: boolean;
  type: string;
}

/**
 * Determines whether a given NetInfo state represents an active internet connection.
 * Returns false if explicitly disconnected or if internet is explicitly unreachable.
 */
export function isOnlineFromNetInfoState(state: NetInfoState | null | undefined): boolean {
  if (!state) return false;
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === false) return false;
  return Boolean(state.isConnected);
}

/**
 * Fetches the current network status.
 */
export async function getNetworkStatus(): Promise<NetworkStatus> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      isConnected: false,
      isInternetReachable: false,
      isOnline: false,
      type: 'none',
    };
  }

  try {
    const state = await NetInfo.fetch();
    const isOnline = isOnlineFromNetInfoState(state);
    return {
      isConnected: Boolean(state.isConnected),
      isInternetReachable: state.isInternetReachable,
      isOnline,
      type: state.type || 'unknown',
    };
  } catch {
    const online = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.onLine : true;
    return {
      isConnected: online,
      isInternetReachable: online,
      isOnline: online,
      type: 'unknown',
    };
  }
}

/**
 * Fast internet connectivity check.
 * Checks NetInfo first. If definitely disconnected or unreachable, returns false immediately
 * without network delay. If indeterminate, falls back to a lightweight HTTP ping.
 */
export async function checkDeviceOnline(options?: {
  pingFallback?: boolean;
  pingTimeoutMs?: number;
}): Promise<boolean> {
  const { pingFallback = true, pingTimeoutMs = 2500 } = options || {};

  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    return navigator.onLine;
  }

  try {
    const state = await NetInfo.fetch();
    if (state.isConnected === false || state.isInternetReachable === false) {
      return false;
    }
    if (state.isConnected === true && state.isInternetReachable === true) {
      return true;
    }
  } catch {
    // NetInfo fetch unavailable, proceed to ping fallback
  }

  if (!pingFallback) {
    return true;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), pingTimeoutMs);
    const response = await fetch('https://www.google.com/generate_204', {
      method: 'HEAD',
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeoutId);
    return response.status === 204 || response.ok;
  } catch {
    return false;
  }
}

/**
 * Subscribes to real-time network connectivity changes.
 * Returns an unsubscribe cleanup callback.
 */
export function subscribeNetworkStatus(
  listener: (status: NetworkStatus) => void
): () => void {
  try {
    const unsubscribe: NetInfoSubscription = NetInfo.addEventListener((state) => {
      const isOnline = isOnlineFromNetInfoState(state);
      listener({
        isConnected: Boolean(state.isConnected),
        isInternetReachable: state.isInternetReachable,
        isOnline,
        type: state.type || 'unknown',
      });
    });
    return () => {
      try {
        unsubscribe();
      } catch {
        // no-op
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * Executes a callback whenever the device transitions from offline to online.
 * Includes debouncing to prevent flapping on unstable networks.
 */
export function onNetworkReconnect(
  callback: () => void | Promise<void>,
  optionsOrDebounce?: number | { debounceMs?: number; initialIsOnline?: boolean }
): () => void {
  const debounceMs =
    typeof optionsOrDebounce === 'number'
      ? optionsOrDebounce
      : optionsOrDebounce?.debounceMs ?? 1200;
  const initialIsOnline =
    typeof optionsOrDebounce === 'object' ? optionsOrDebounce.initialIsOnline : undefined;

  let wasOffline = initialIsOnline !== undefined ? !initialIsOnline : false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  if (initialIsOnline === undefined) {
    getNetworkStatus()
      .then((status) => {
        wasOffline = !status.isOnline;
      })
      .catch(() => {});
  }

  const unsubscribe = subscribeNetworkStatus((status) => {
    if (!status.isOnline) {
      wasOffline = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
    } else if (wasOffline && status.isOnline) {
      wasOffline = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        try {
          const res = callback();
          if (res && typeof res.then === 'function') {
            res.catch(() => {});
          }
        } catch {
          // Ignore uncaught callback errors
        }
      }, debounceMs);
    }
  });

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    unsubscribe();
  };
}

/**
 * React hook that provides live network status.
 */
export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState<NetworkStatus>({
    isConnected: true,
    isInternetReachable: true,
    isOnline: true,
    type: 'unknown',
  });

  useEffect(() => {
    getNetworkStatus().then(setStatus);
    const unsubscribe = subscribeNetworkStatus(setStatus);
    return unsubscribe;
  }, []);

  return status;
}
