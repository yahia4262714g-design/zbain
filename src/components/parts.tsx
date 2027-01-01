import { Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useMediaUrl } from '../lib/media.ts';
import { STATUS_LABEL, STATUS_STAGE } from '../lib/status.ts';
import type { Ad, Client, Status } from '../lib/types.ts';
import { Growth } from './icons.tsx';
import { cx } from './ui.tsx';

/** Two soft greens that stay the same for the same brand, so cards without a picture still look different. */
function toneOf(text: string): number {
  let sum = 0;
  for (const char of text) sum = (sum * 31 + char.charCodeAt(0)) % 997;
  return sum % 3;
}

const TONES = [
  'linear-gradient(160deg, #a5d478 0%, #6fa73e 100%)',
  'linear-gradient(160deg, #5f9136 0%, #2f4d1a 100%)',
  'linear-gradient(160deg, #f6cb70 0%, #dd9c2b 100%)',
];
const TONE_TEXT = ['#15220b', '#f2f8ea', '#2e1f02'];

/** The ad's picture: its cover, else the first product image, else a designed card with the brand name. */
export function Cover({ ad, name, className, big }: { ad: Ad; name: string; className?: string; big?: boolean }) {
  const url = useMediaUrl(ad.coverId ?? ad.imageIds[0]);
  const hasPicture = Boolean(ad.coverId ?? ad.imageIds[0]);
  const tone = toneOf(name || ad.id);
  if (url) return <img src={url} alt="" draggable={false} className={cx('size-full object-cover', className)} />;
  if (hasPicture) return <div className={cx('size-full bg-sunken', className)} />;
  return (
    <div
      className={cx('relative flex size-full items-center justify-center overflow-hidden p-2 text-center', className)}
      style={{ background: TONES[tone], color: TONE_TEXT[tone] }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="absolute -bottom-[12%] h-[78%] opacity-15" fill="currentColor">
        <path d="M52 100C52 62 72 40 100 37C101 76 82 99 52 100Z" />
        <path d="M48 100C48 62 28 40 0 37C-1 76 18 99 48 100Z" />
      </svg>
      <span className={cx('relative line-clamp-3 font-bold leading-snug text-balance break-words', big ? 'text-3xl' : name.length < 14 ? 'text-[22px]' : 'text-[17px]')}>
        {name}
      </span>
    </div>
  );
}

export function Thumb({ ad, name }: { ad: Ad; name: string }) {
  return (
    <span className="block h-[68px] w-[54px] flex-none overflow-hidden rounded-xl">
      {ad.coverId || ad.imageIds[0] ? <Cover ad={ad} name={name} /> : <Cover ad={ad} name={name.trim().slice(0, 1)} />}
    </span>
  );
}

export function Avatar({ client, size = 52 }: { client: Client; size?: number }) {
  const url = useMediaUrl(client.logoId);
  const tone = toneOf(client.brand);
  return (
    <span
      className="grid flex-none place-items-center overflow-hidden rounded-full font-bold"
      style={{ width: size, height: size, fontSize: size * 0.4, background: TONES[tone], color: TONE_TEXT[tone] }}
      aria-hidden="true"
    >
      {url ? <img src={url} alt="" className="size-full object-cover" /> : client.brand.trim().slice(0, 1)}
    </span>
  );
}

const PILL: Record<Status, string> = {
  ready: 'bg-sunken text-ink',
  scheduled: 'bg-honey-soft text-honey-ink',
  sent: 'bg-sunken text-ink',
  replied: 'bg-accent-soft text-accent-ink',
  interested: 'bg-accent-soft text-accent-ink',
  agreed: 'bg-accent text-on-accent',
  rejected: 'bg-sunken text-muted line-through decoration-1',
};

export function StatusPill({ status, className }: { status: Status; className?: string }) {
  return (
    <span className={cx('inline-flex h-7 flex-none items-center rounded-full px-3 text-[13px] font-medium', PILL[status], className)}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export const StatusMark = ({ status, size }: { status: Status; size?: number }) => (
  <Growth stage={STATUS_STAGE[status]} size={size} />
);

/** Full screen player. The video is only read from the phone when it opens. */
export function PlayerOverlay({ videoId, onClose }: { videoId: string; onClose: () => void }) {
  const url = useMediaUrl(videoId);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="الفيديو" className="backdrop fixed inset-0 z-50 flex flex-col bg-black pb-[env(safe-area-inset-bottom)]">
      {/* Its own row: iOS puts volume and full screen buttons in the corners of the video. */}
      <div className="flex px-4 pt-[calc(env(safe-area-inset-top)+8px)] pb-2">
        <button type="button" onClick={onClose} className="min-h-11 rounded-full bg-white/20 px-5 font-medium text-white">إغلاق</button>
      </div>
      {url && !failed && (
        <video
          src={url}
          controls
          autoPlay
          playsInline
          className="min-h-0 w-full flex-1 object-contain"
          onError={() => setFailed(true)}
        />
      )}
      {failed && <p className="m-auto px-8 text-center text-white">ما قدر الجهاز يشغّل هالفيديو هون.</p>}
    </div>
  );
}

export const PlayBadge = ({ size = 22 }: { size?: number }) => (
  <span
    className="grid place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm"
    style={{ width: size * 2, height: size * 2 }}
  >
    <Play size={size} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
  </span>
);
