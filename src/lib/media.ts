import { useEffect, useState } from 'react';
import { db, newId } from './db.ts';
import { coverFromVideo, shrinkImage } from './cover.ts';
import { isQuotaError } from './storage.ts';
import type { Media, MediaKind } from './types.ts';

export async function saveMedia(kind: MediaKind, blob: Blob, name: string): Promise<string> {
  const id = newId();
  const type = blob.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg');
  await putMedia({ id, kind, name, type, size: blob.size, createdAt: Date.now() }, blob);
  return id;
}

export async function putMedia(media: Media, blob: Blob) {
  const write = (data: Blob | ArrayBuffer) =>
    db.transaction('rw', db.media, db.files, async () => {
      await db.files.put({ id: media.id, data });
      await db.media.put(media);
    });
  try {
    await write(blob);
  } catch (error) {
    if (isQuotaError(error)) throw error;
    // Safari refuses files in some cases (private tabs, files that still point to Photos). Plain bytes always work.
    await write(await blob.arrayBuffer());
  }
}

export async function readMedia(id: string): Promise<Blob | null> {
  const [media, file] = await Promise.all([db.media.get(id), db.files.get(id)]);
  if (!media || !file) return null;
  return file.data instanceof Blob ? file.data : new Blob([file.data], { type: media.type });
}

export const deleteMedia = (ids: string[]) =>
  db.transaction('rw', db.media, db.files, async () => {
    await db.media.bulkDelete(ids);
    await db.files.bulkDelete(ids);
  });

export const isVideo = (file: File) => file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name);

/** A still for the grid: taken from a video, or a shrunk copy of a picture. */
export const makeCover = (file: File): Promise<Blob | null> =>
  isVideo(file) ? coverFromVideo(file) : shrinkImage(file, 1100);

/** Read the whole video into memory so navigator.share can run instantly inside the tap. */
export async function loadVideoFile(videoId: string, baseName: string): Promise<File | null> {
  const media = await db.media.get(videoId);
  if (!media) return null;
  const buffer = await (await readMedia(videoId))?.arrayBuffer();
  if (!buffer) return null;
  const extension = media.type.includes('quicktime') ? 'mov' : media.type.includes('webm') ? 'webm' : 'mp4';
  return new File([buffer], `${baseName || 'ad'}.${extension}`, { type: media.type });
}

// One object URL per picture, shared by every place that shows it.
const urls = new Map<string, string>();

export function useMediaUrl(id: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (id ? (urls.get(id) ?? null) : null));
  useEffect(() => {
    let alive = true;
    if (!id) {
      setUrl(null);
      return;
    }
    const cached = urls.get(id);
    if (cached) {
      setUrl(cached);
      return;
    }
    setUrl(null);
    readMedia(id).then((blob) => {
      if (!blob) return;
      const next = urls.get(id) ?? URL.createObjectURL(blob);
      urls.set(id, next);
      if (alive) setUrl(next);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

export function forgetUrls(ids: string[]) {
  for (const id of ids) {
    const url = urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
  }
}
