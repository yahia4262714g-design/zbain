import { useEffect } from 'react';
import { local } from './local.ts';

// While you look something up in another app, the phone may close this one. What was typed is kept on the device
// until it is saved or the screen is left on purpose, and comes back when the same screen opens again.

const KEY = 'typed';
const DAY = 24 * 60 * 60 * 1000;

export function readTyped<T>(screen: string): Partial<T> {
  try {
    const kept = JSON.parse(local.get(KEY) ?? '{}') as { screen?: string; at?: number; values?: Partial<T> };
    return kept.screen === screen && Date.now() - (kept.at ?? 0) < DAY ? (kept.values ?? {}) : {};
  } catch {
    return {};
  }
}

export function useKeepTyped(screen: string, values: object) {
  const text = JSON.stringify(values);
  useEffect(() => {
    local.set(KEY, `{"screen":${JSON.stringify(screen)},"at":${Date.now()},"values":${text}}`);
  }, [screen, text]);
  // Runs when the screen is left inside the app, not when the phone closes it.
  useEffect(() => () => local.remove(KEY), []);
}
