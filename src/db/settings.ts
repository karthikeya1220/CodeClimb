import type { SQLiteDatabase } from 'expo-sqlite';

import type { AppSettings, ThemePreference } from '@/types';

/**
 * Defaults used on first launch and for any key that fails to read back.
 * `themePreference: 'light'` makes the app light-first regardless of the OS;
 * users can still pick Dark or follow the system in Profile → Appearance.
 */
export const DEFAULT_SETTINGS: AppSettings = {
  themePreference: 'light',
  dailyGoal: 3,
  remindUpsolve: true,
};

type SettingKey = keyof AppSettings;

/** Reads every stored setting, falling back to `DEFAULT_SETTINGS` per key. */
export async function loadSettings(db: SQLiteDatabase): Promise<AppSettings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM settings',
  );
  const stored = new Map(rows.map((row) => [row.key, row.value]));

  const rawTheme = stored.get('themePreference');
  const rawGoal = stored.get('dailyGoal');
  const rawRemind = stored.get('remindUpsolve');

  const parsedGoal = rawGoal === undefined ? Number.NaN : Number(rawGoal);

  return {
    themePreference: isThemePreference(rawTheme) ? rawTheme : DEFAULT_SETTINGS.themePreference,
    dailyGoal:
      Number.isFinite(parsedGoal) && parsedGoal >= 1 && parsedGoal <= 20
        ? Math.round(parsedGoal)
        : DEFAULT_SETTINGS.dailyGoal,
    remindUpsolve: rawRemind === undefined ? DEFAULT_SETTINGS.remindUpsolve : rawRemind === 'true',
  };
}

/** Persists a partial settings patch; existing keys are overwritten. */
export async function saveSettings(db: SQLiteDatabase, patch: Partial<AppSettings>): Promise<void> {
  const entries = Object.entries(patch) as [SettingKey, AppSettings[SettingKey]][];
  if (entries.length === 0) {
    return;
  }

  await db.withTransactionAsync(async () => {
    for (const [key, value] of entries) {
      await db.runAsync(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        key,
        String(value),
      );
    }
  });
}

function isThemePreference(value: string | undefined): value is ThemePreference {
  return value === 'system' || value === 'dark' || value === 'light';
}
