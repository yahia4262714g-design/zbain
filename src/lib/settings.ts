import { db } from './db.ts';
import type { Settings } from './types.ts';

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  countryCode: '970',
  followUpEnabled: true,
  followUpDays: 3,
  currency: '₪',
  theme: 'auto',
  prefillWhatsApp: false,
  coverOnly: false,
  lastBackupAt: null,
  backupSnoozedUntil: null,
  firstUseAt: 0,
};

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get('main')) };
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    await db.settings.put({ ...(await getSettings()), ...patch, id: 'main' });
  });
}

const THEME_KEY = 'theme';
const BAR = { light: '#f2f6ec', dark: '#11180c' };

/** Also kept in localStorage so index.html can paint the right colours before the app loads. */
export function applyTheme(choice: Settings['theme']) {
  localStorage.setItem(THEME_KEY, choice);
  const dark = choice === 'dark' || (choice === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BAR.dark : BAR.light);
}
