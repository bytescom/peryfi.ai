import { Platform } from 'react-native';

const KEY = 'peryfi-screenshot-block';

export async function applyScreenshotBlock(enabled: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  const capture = await import('expo-screen-capture');
  if (enabled) await capture.preventScreenCaptureAsync(KEY);
  else await capture.allowScreenCaptureAsync(KEY);
}
