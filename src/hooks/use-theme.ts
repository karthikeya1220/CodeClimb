import { useColorScheme } from 'react-native';

import { Colors, OledColors, type ThemeColors } from '@/constants/theme';
import { useSettingsStore } from '@/store/settings';

/**
 * Resolves the active scheme from the persisted preference (falling back to the
 * OS setting) with light as the default before settings have hydrated.
 */
export function useColorSchemePreference(): 'light' | 'dark' {
  const preference = useSettingsStore((state) => state.settings.themePreference);
  const system = useColorScheme();

  if (preference === 'system') {
    return system === 'light' ? 'light' : 'dark';
  }
  return preference;
}

/** Colors for the active theme. Read-only, never mutated by components. */
export function useTheme(): ThemeColors {
  const scheme = useColorSchemePreference();
  const oledMode = useSettingsStore((state) => state.settings.oledMode);
  if (scheme === 'dark' && oledMode) {
    return OledColors;
  }
  return Colors[scheme];
}
