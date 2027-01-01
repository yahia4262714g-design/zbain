import { useState } from 'react';
import { formatDate, formatTime, relativeDay } from '../lib/dates.ts';
import type { HistoryItem, HistoryType } from '../lib/types.ts';
import { cx } from './ui.tsx';

export type TimelineItem = HistoryItem & { tag?: string };

const STRONG: HistoryType[] = ['sent', 'followup', 'liked', 'price', 'status'];

/** Newest first. Long histories open on demand so the page stays calm. */
export function Timeline({ items }: { items: TimelineItem[] }) {
  const [all, setAll] = useState(false);
  const sorted = [...items].reverse().sort((a, b) => b.at - a.at);
  const shown = all ? sorted : sorted.slice(0, 5);
  return (
    <div>
      <ol className="relative grid gap-4 ps-6">
        <span aria-hidden="true" className="absolute inset-y-2 start-[5px] w-0.5 rounded-full bg-line" />
        {shown.map((item, i) => (
          <li key={`${item.at}-${i}`} className="relative">
            <span
              aria-hidden="true"
              className={cx('absolute -start-6 top-2 size-3 rounded-full border-2 border-bg', STRONG.includes(item.type) ? 'bg-accent' : 'bg-line')}
            />
            <p>{item.text}{item.tag && <span className="text-muted"> · {item.tag}</span>}</p>
            <p className="text-sm text-muted">
              <time dateTime={new Date(item.at).toISOString()} title={formatDate(item.at)}>{relativeDay(item.at)} {formatTime(item.at)}</time>
            </p>
            {item.detail && (
              <details className="mt-1.5 rounded-2xl bg-sunken px-4 py-2.5">
                <summary className="text-[15px] text-accent-ink">شوف المسج</summary>
                <p dir="auto" className="mt-2 break-words whitespace-pre-wrap">{item.detail}</p>
              </details>
            )}
          </li>
        ))}
      </ol>
      {sorted.length > 5 && (
        <button type="button" className="btn btn-plain mt-2 w-full" onClick={() => setAll(!all)}>
          {all ? 'اعرض أقل' : `اعرض الكل (${sorted.length})`}
        </button>
      )}
    </div>
  );
}
