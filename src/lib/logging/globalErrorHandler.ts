import { Platform } from 'react-native';
import { captureError } from './sentry';

let isInstalled = false;

/**
 * Layer 3: Final safety net for unhandled background task rejections and JS exceptions.
 * Intercepts uncaught rejections and logs them safely without hard crashes.
 */
export function installGlobalErrorHandler(): void {
  if (isInstalled) return;
  isInstalled = true;

  // 1. React Native ErrorUtils catch-all
  if (typeof global !== 'undefined' && (global as any).ErrorUtils) {
    const errorUtils = (global as any).ErrorUtils;
    const originalHandler = errorUtils.getGlobalHandler?.();

    errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
      captureError(error, {
        isFatal: Boolean(isFatal),
        source: 'ErrorUtils.globalHandler',
      });

      // In development, preserve default dev feedback
      if (__DEV__ && originalHandler) {
        originalHandler(error, isFatal);
      }
    });
  }

  // 2. Web unhandled rejection & global window error catch-alls
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('unhandledrejection', (event) => {
      captureError(event.reason || 'Unhandled Promise Rejection', {
        source: 'unhandledrejection',
      });
    });

    window.addEventListener('error', (event) => {
      captureError(event.error || event.message, {
        source: 'window.error',
        filename: event.filename,
        lineno: event.lineno,
      });
    });
  }
}
