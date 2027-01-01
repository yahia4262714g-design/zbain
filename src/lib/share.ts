import { cloud } from './cloud.ts';

export type ShareResult = 'shared' | 'cancelled' | 'blocked';

export function canShareFiles(files: File[]): boolean {
  try {
    return typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files }));
  } catch {
    return false;
  }
}

/**
 * Must be called directly inside a tap handler: navigator.share runs before any await.
 * Only files are passed. iOS can drop the file or the text when they are combined.
 */
export function shareFiles(files: File[]): Promise<ShareResult> {
  let pending: Promise<void>;
  try {
    pending = navigator.share({ files });
  } catch {
    return Promise.resolve('blocked');
  }
  return pending.then(
    () => 'shared' as const,
    (error: unknown) => ((error as Error)?.name === 'AbortError' ? 'cancelled' : 'blocked'),
  );
}

/** Hand a file to the phone: the share sheet where there is one, else a download. Call it directly inside a tap. */
export function saveFile(file: File): Promise<ShareResult> {
  if (cloud) return cloud.save(file);
  const download = (): ShareResult => {
    downloadFile(file);
    return 'shared';
  };
  if (!canShareFiles([file])) return Promise.resolve(download());
  return shareFiles([file]).then((result) => (result === 'blocked' ? download() : result));
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
