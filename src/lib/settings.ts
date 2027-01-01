import { db } from './db.ts';
import { local } from './local.ts';
import { IN_CLAUDE } from './platform.ts';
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

/**
 * Inside Claude "automatic" follows Claude's own theme, which it writes on the page before and while it is open.
 * theme.js keeps the first value in data-host-theme; later ones arrive through the observer.
 */
let hostChanges: MutationObserver | undefined;
function followHost(choice: Settings['theme']) {
  const root = document.documentElement;
  hostChanges?.disconnect();
  hostChanges = new MutationObserver(() => {
    root.dataset.hostTheme = root.dataset.theme ?? '';
    applyTheme(choice);
  });
  hostChanges.observe(root, { attributeFilter: ['data-theme'] });
}

/** Also kept in localStorage so index.html can paint the right colours before the app loads. */
export function applyTheme(choice: Settings['theme']) {
  local.set(THEME_KEY, choice);
  const root = document.documentElement;
  const auto = root.dataset.hostTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const dark = (choice === 'auto' ? auto : choice) === 'dark';
  hostChanges?.disconnect();
  root.dataset.theme = dark ? 'dark' : 'light';
  if (IN_CLAUDE) followHost(choice);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BAR.dark : BAR.light);
}
