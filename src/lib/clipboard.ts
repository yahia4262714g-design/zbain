/**
 * Copy inside the same tap that leaves the app.
 * The synchronous way goes first because iOS can suspend the page before an async copy finishes.
 */
export function copyText(text: string): boolean {
  if (!text) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true;
  area.setAttribute('aria-hidden', 'true');
  // 16px stops iOS from zooming; fixed position stops the page from jumping.
  area.style.cssText = 'position:fixed;top:0;inset-inline-start:0;width:1px;height:1px;opacity:0;font-size:16px;';
  document.body.appendChild(area);
  const active = document.activeElement as HTMLElement | null;
  let ok = false;
  try {
    area.focus({ preventScroll: true });
    area.setSelectionRange(0, area.value.length);
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  active?.focus?.({ preventScroll: true });

  if (!ok && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => undefined);
    ok = true;
  }
  return ok;
}

/** Returns null when the browser refuses, so the screen can ask for a manual paste. */
export async function readClipboard(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
