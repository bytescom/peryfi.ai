import { Platform, type ViewStyle } from 'react-native';

// React Native web mounts Modal outside the app root. Match the preview frame
// so the scrim, sheet and rounded corners all share the same clipping bounds.
export const webFrame = {
  maxWidth: 430,
  maxHeight: 900,
  borderRadius: 38,
  overflow: 'hidden',
} satisfies ViewStyle;

export const webFrameInsets = { paddingVertical: 20, paddingHorizontal: 16 };

export const webModalFrame: ViewStyle | undefined = Platform.OS === 'web'
  ? {
      ...webFrame,
      position: 'absolute',
      top: webFrameInsets.paddingVertical,
      bottom: webFrameInsets.paddingVertical,
      left: webFrameInsets.paddingHorizontal,
      right: webFrameInsets.paddingHorizontal,
      margin: 'auto',
    }
  : undefined;
