import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { CodeClimbWidgetProps } from './types';

type WidgetHandle = {
  updateSnapshot: (props: CodeClimbWidgetProps) => void;
};

let lastKey: string | null = null;
let warnedMissingModule = false;

function getWidget(): WidgetHandle | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  // The ExpoWidgets native module only exists in a development/production build,
  // never in Expo Go. Skip before requiring the widget component so a missing
  // module degrades to a no-op instead of throwing into the root layout.
  if (!requireOptionalNativeModule('ExpoWidgets')) {
    if (__DEV__ && !warnedMissingModule) {
      warnedMissingModule = true;
      console.warn(
        'ExpoWidgets native module not found — the home-screen widget is disabled. Run a development build (npx expo run:android) to enable it.',
      );
    }
    return null;
  }
  if (Platform.OS === 'ios') {
    // Platform-specific file is resolved at runtime by Metro.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('./CodeClimbWidget.ios') as { default: WidgetHandle }).default;
  }
  if (Platform.OS === 'android') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('./CodeClimbWidget.android') as { default: WidgetHandle }).default;
  }
  return null;
}

/**
 * Pushes the latest due count and streak to the home-screen widget.
 * Best-effort: missing native target or web never throws into app code.
 */
export function syncCodeClimbWidget(props: CodeClimbWidgetProps): void {
  const key = `${props.due}:${props.streak}`;
  if (key === lastKey) return;
  try {
    const widget = getWidget();
    if (!widget) return;
    widget.updateSnapshot(props);
    lastKey = key;
  } catch {
    // Widget updates must never block the app.
  }
}

/** Clears the widget snapshot on sign-out. */
export function resetCodeClimbWidget(): void {
  lastKey = null;
  try {
    getWidget()?.updateSnapshot({ due: 0, streak: 0 });
  } catch {
    // Widget updates must never block the app.
  }
}
