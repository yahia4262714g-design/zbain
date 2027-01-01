import { cloud } from './cloud.ts';
import { db } from './db.ts';

export function isQuotaError(error: unknown): boolean {
  const e = error as { name?: string; message?: string; inner?: unknown } | null;
  if (!e) return false;
  if (e.name === 'QuotaExceededError' || /quota|not enough space|disk/i.test(e.message ?? '')) return true;
  return e.inner ? isQuotaError(e.inner) : false;
}

/** Ask the browser not to clear the data when the phone runs low on space. */
export async function askForPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export interface Usage {
  videos: number;
  videoCount: number;
  images: number;
  quota: number | null;
  persisted: boolean;
}

export async function readUsage(): Promise<Usage> {
  const usage: Usage = { videos: 0, videoCount: 0, images: 0, quota: null, persisted: false };
  if (cloud) {
    const used = await cloud.usage();
    return { ...usage, images: used?.bytes ?? 0, quota: used?.maxBytes ?? null, persisted: true };
  }
  await db.media.each((media) => {
    if (media.kind === 'video') {
      usage.videos += media.size;
      usage.videoCount += 1;
    } else usage.images += media.size;
  });
  try {
    usage.quota = (await navigator.storage?.estimate?.())?.quota ?? null;
    usage.persisted = (await navigator.storage?.persisted?.()) ?? false;
  } catch {
    /* The numbers above are still useful without the browser estimate. */
  }
  return usage;
}

export function formatBytes(bytes: number): string {
  const [value, unit] =
    bytes >= 1e9 ? [bytes / 1e9, 'GB'] : bytes >= 1e6 ? [bytes / 1e6, 'MB'] : [bytes / 1e3, 'KB'];
  const text = value >= 100 || unit === 'KB' ? Math.round(value) : Math.round(value * 10) / 10;
  return `\u2066${text} ${unit}\u2069`;
}
