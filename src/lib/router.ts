import { useSyncExternalStore } from 'react';

export interface Route {
  /** First part of the path, for example "ad" in #/ad/123. */
  name: string;
  id: string | null;
  query: URLSearchParams;
  path: string;
}

function parse(): Route {
  const path = location.hash.replace(/^#\/?/, '') || 'today';
  const [pathname, search = ''] = path.split('?');
  const [name, id = null] = pathname.split('/');
  return { name, id, query: new URLSearchParams(search), path };
}

let current = parse();
let depth = (history.state?.depth as number | undefined) ?? 0;
const listeners = new Set<() => void>();
const scrolls = new Map<string, number>();

function update() {
  current = parse();
  listeners.forEach((listener) => listener());
}

window.addEventListener('popstate', () => {
  scrolls.set(current.path, window.scrollY);
  depth = (history.state?.depth as number | undefined) ?? 0;
  update();
});

export function navigate(path: string, options: { replace?: boolean } = {}) {
  scrolls.set(current.path, window.scrollY);
  const url = `#/${path}`;
  if (options.replace) history.replaceState({ depth }, '', url);
  else {
    depth += 1;
    history.pushState({ depth }, '', url);
    scrolls.delete(path);
  }
  update();
}

/** Go back inside the app. After a cold start there is nothing behind, so use the fallback. */
export function goBack(fallback = 'today') {
  if (depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

export const savedScroll = (path: string) => scrolls.get(path) ?? 0;

export function useRoute(): Route {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
