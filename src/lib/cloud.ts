import type { ShareResult } from './share.ts';

/** Where pictures live and how files are handed over when the app runs as a page inside Claude. */
export interface Cloud {
  url(asset: string): string;
  upload(blob: Blob): Promise<string>;
  remove(asset: string): void;
  usage(): Promise<{ bytes: number; maxBytes: number } | null>;
  save(file: File): Promise<ShareResult>;
}

/** Null in the normal app, where everything stays on the phone. Set once at start by src/claude/main.tsx. */
export let cloud: Cloud | null = null;
export const setCloud = (next: Cloud) => void (cloud = next);
