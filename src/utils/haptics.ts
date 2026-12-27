import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const supported = Platform.OS !== 'web';

function run(action: () => Promise<void>) {
  if (supported) action().catch(() => {});
}

/**
 * The app's whole haptic vocabulary. Every tappable surface draws from these six so a tap
 * means the same thing on any screen; callers never pick a raw `ImpactFeedbackStyle`.
 */
export const haptics = {
  /** A control was tapped — chips, rows, icon buttons. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A primary action was committed — save, confirm, add. */
  press: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** The selection moved — tabs, segments, steppers. */
  selection: () => run(() => Haptics.selectionAsync()),
  /** Something was completed successfully. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something needs a second look — usually paired with a destructive or caution state. */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  /** An action failed. */
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
