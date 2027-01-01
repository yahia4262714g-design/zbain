import { ImagePlus, LoaderCircle, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { isVideo, makeCover, useMediaUrl } from '../lib/media.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { formatBytes } from '../lib/storage.ts';
import { cx } from './ui.tsx';

export interface Picked {
  file: File;
  video: boolean;
  cover: Blob | null;
  working: boolean;
}

/** Read the picked file and prepare its cover right away, so saving feels instant. */
export function usePicked() {
  const [picked, setPicked] = useState<Picked | null>(null);
  async function pick(file: File) {
    const video = isVideo(file);
    setPicked({ file, video, cover: null, working: true });
    const cover = await makeCover(file);
    setPicked((current) => (current?.file === file ? { ...current, cover, working: false } : current));
  }
  return { picked, pick, clear: () => setPicked(null) };
}

export function useBlobUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** A styled label around the system picker. On iPhone it opens the Photos library directly. */
export function FilePick({ accept, multiple, onFiles, className, children, label }: {
  accept: string; multiple?: boolean; onFiles: (files: File[]) => void; className?: string; children: ReactNode; label: string;
}) {
  return (
    <label className={cx('relative cursor-pointer', className)}>
      {children}
      <input
        type="file" accept={accept} multiple={multiple} aria-label={label}
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

export function PickedPreview({ picked, onClear, className }: { picked: Picked; onClear: () => void; className?: string }) {
  const url = useBlobUrl(picked.cover);
  return (
    <div className={cx('relative overflow-hidden rounded-2xl bg-sunken', className)}>
      {url && <img src={url} alt="" className="size-full object-cover" />}
      {picked.working && <LoaderCircle className="absolute inset-0 m-auto animate-spin text-muted" size={28} />}
      {!picked.working && !url && (
        <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-xs text-muted">الفيديو جاهز، بدون غلاف</span>
      )}
      <button
        type="button" aria-label="شيل الملف" onClick={onClear}
        className="absolute end-1.5 top-1.5 grid size-9 place-items-center rounded-full bg-black/55 text-white"
      >
        <X size={18} />
      </button>
      {picked.video && !IN_CLAUDE && (
        <span className="absolute bottom-1.5 start-1.5 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">
          {formatBytes(picked.file.size)}
        </span>
      )}
    </div>
  );
}

export function StoredImage({ id, className }: { id: string; className?: string }) {
  const url = useMediaUrl(id);
  return url ? <img src={url} alt="" className={cx('object-cover', className)} /> : <span className={cx('block bg-sunken', className)} />;
}

/** Product pictures: the ones already saved plus new ones waiting for the save button. */
export function ImagesPicker({ ids, files, onIds, onFiles }: {
  ids: string[]; files: File[]; onIds: (ids: string[]) => void; onFiles: (files: File[]) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {ids.map((id) => (
        <Tile key={id} onRemove={() => onIds(ids.filter((x) => x !== id))}><StoredImage id={id} className="size-full" /></Tile>
      ))}
      {files.map((file, i) => (
        <Tile key={file.name + i} onRemove={() => onFiles(files.filter((_, n) => n !== i))}><FileImage file={file} /></Tile>
      ))}
      <FilePick
        accept="image/*" multiple label="ضيف صور للمنتج" onFiles={(added) => onFiles([...files, ...added])}
        className="grid aspect-square place-items-center rounded-2xl border-[1.5px] border-dashed border-line text-muted"
      >
        {ids.length + files.length ? <Plus size={24} /> : <ImagePlus size={24} />}
      </FilePick>
    </div>
  );
}

function FileImage({ file }: { file: File }) {
  const url = useBlobUrl(file);
  return url ? <img src={url} alt="" className="size-full object-cover" /> : null;
}

const Tile = ({ children, onRemove }: { children: ReactNode; onRemove: () => void }) => (
  <div className="relative aspect-square overflow-hidden rounded-2xl">
    {children}
    <button
      type="button" aria-label="شيل الصورة" onClick={onRemove}
      className="absolute end-1 top-1 grid size-8 place-items-center rounded-full bg-black/55 text-white"
    >
      <Trash2 size={15} />
    </button>
  </div>
);
