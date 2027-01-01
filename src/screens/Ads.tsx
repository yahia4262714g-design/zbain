import { ArrowUpDown, Check, Search, X } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../lib/data.tsx';
import { navigate } from '../lib/router.ts';
import { GROUP_LABEL, groupOf, type StatusGroup } from '../lib/status.ts';
import { searchKey } from '../lib/text.ts';
import type { Ad } from '../lib/types.ts';
import { Growth } from '../components/icons.tsx';
import { Cover, PlayBadge, PlayerOverlay, StatusMark } from '../components/parts.tsx';
import { Empty, MenuSheet, TabTitle } from '../components/ui.tsx';
import { STATUS_LABEL } from '../lib/status.ts';
import { useHasVideo } from './shared.tsx';

export type Filter = 'all' | StatusGroup | 'draft' | 'archived';
type Sort = 'new' | 'old' | 'plan' | 'brand';
const SORTS: [Sort, string][] = [['new', 'الأحدث'], ['old', 'الأقدم'], ['plan', 'حسب الموعد'], ['brand', 'حسب البراند']];

export function SearchBar({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="relative">
      <Search size={20} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted" />
      <input
        type="text" inputMode="search" enterKeyHint="search" aria-label={label} placeholder={label} value={value} autoComplete="off"
        onChange={(e) => onChange(e.target.value)} className="field border-transparent ps-12! pe-12!"
      />
      {value && (
        <button type="button" aria-label="امسح البحث" className="icon-btn absolute end-1.5 top-1/2 -translate-y-1/2 text-muted" onClick={() => onChange('')}>
          <X size={18} />
        </button>
      )}
    </div>
  );
}

export function Filters<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: string; count: number }[]; onChange: (value: T) => void;
}) {
  return (
    <div className="scroll-x mt-3 py-1" role="group" aria-label="فلتر">
      {options.map((option) => (
        <button key={option.value} type="button" className="chip" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
          {option.value !== 'all' && <span className="text-sm opacity-70 tabular-nums">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Ads({ filter }: { filter: Filter }) {
  const data = useData();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [sorting, setSorting] = useState(false);
  const [playing, setPlaying] = useState<Ad | null>(null);

  const brandOf = (ad: Ad) => (ad.clientId ? data.clientById.get(ad.clientId)?.brand : ad.title) ?? '';
  const groups = (f: Filter): Ad[] => {
    if (f === 'archived') {
      const active = new Set(data.activeAds);
      return data.ads.filter((ad) => !active.has(ad));
    }
    if (f === 'all') return data.activeAds;
    if (f === 'draft') return data.activeAds.filter((ad) => !ad.clientId);
    return data.activeAds.filter((ad) => ad.clientId && groupOf(data.latest.get(ad.id)?.status ?? 'ready') === f);
  };
  const filters: Filter[] = ['all', 'ready', 'sent', 'replied', 'agreed', 'rejected', 'draft', 'archived'];
  const labels: Record<Filter, string> = { all: 'الكل', ...GROUP_LABEL, draft: 'مسودات', archived: 'الأرشيف' };
  const options = filters
    .map((value) => ({ value, label: labels[value], count: groups(value).length }))
    .filter((o) => o.count > 0 || o.value === filter || ['all', 'ready', 'sent', 'replied', 'agreed'].includes(o.value));

  const key = searchKey(query);
  const shown = groups(filter)
    .filter((ad) => {
      if (!key) return true;
      const client = ad.clientId ? data.clientById.get(ad.clientId) : undefined;
      return searchKey([ad.title, ad.product, ad.notes, client?.brand, client?.instagram].join(' ')).includes(key);
    })
    .sort((a, b) => {
      if (sort === 'old') return a.createdAt - b.createdAt;
      if (sort === 'brand') return brandOf(a).localeCompare(brandOf(b), 'ar');
      if (sort === 'plan') {
        const plan = (ad: Ad) => data.latest.get(ad.id)?.plannedAt ?? Infinity;
        return plan(a) - plan(b) || b.createdAt - a.createdAt;
      }
      return b.createdAt - a.createdAt;
    });

  return (
    <main className="page">
      <TabTitle title="الإعلانات" actions={
        <button type="button" className="btn btn-plain -me-2 min-h-11 px-2 text-[15px]" onClick={() => setSorting(true)}>
          <ArrowUpDown size={18} />{SORTS.find(([value]) => value === sort)?.[1]}
        </button>
      } />
      {data.ads.length === 0 ? (
        <Empty
          art={<Growth stage={3} size={110} />} title="معرض إعلاناتك هون" body="كل إعلان بتعمله بيطلع هون مع البراند والحالة."
          action={<button type="button" className="btn btn-main btn-big w-full" onClick={() => navigate('new')}>ضيف إعلان</button>}
        />
      ) : (
        <>
          <SearchBar value={query} onChange={setQuery} label="دوّر على براند أو منتج" />
          <Filters value={filter} options={options} onChange={(value) => navigate(value === 'all' ? 'ads' : `ads?f=${value}`, { replace: true })} />
          {shown.length ? (
            <ul className="mt-4 grid grid-cols-2 gap-x-3.5 gap-y-6">
              {shown.map((ad) => <AdTile key={ad.id} ad={ad} brand={brandOf(ad)} onPlay={() => setPlaying(ad)} />)}
            </ul>
          ) : (
            <Empty
              title={key ? 'ما لقينا إشي' : 'ما في إعلانات هون'} body={key ? `ما في إعلان فيه "${query.trim()}".` : undefined}
              action={<button type="button" className="btn btn-soft w-full" onClick={() => { setQuery(''); navigate('ads', { replace: true }); }}>اعرض الكل</button>}
            />
          )}
        </>
      )}
      {playing?.videoId && <PlayerOverlay videoId={playing.videoId} onClose={() => setPlaying(null)} />}
      {sorting && (
        <MenuSheet
          title="الترتيب" onClose={() => setSorting(false)}
          items={SORTS.map(([value, label]) => ({
            label, icon: <Check size={20} className={value === sort ? 'text-accent-ink' : 'invisible'} />, onSelect: () => setSort(value),
          }))}
        />
      )}
    </main>
  );
}

function AdTile({ ad, brand, onPlay }: { ad: Ad; brand: string; onPlay: () => void }) {
  const data = useData();
  const hasVideo = useHasVideo(ad.videoId);
  const status = data.latest.get(ad.id)?.status ?? 'ready';
  const open = () => navigate(`ad/${ad.id}`);
  const name = brand || 'مسودة';
  return (
    <li className="min-w-0">
      <button
        type="button" className="relative block aspect-[4/5] w-full overflow-hidden rounded-[22px]"
        aria-label={hasVideo ? `شغّل فيديو ${name}` : `افتح إعلان ${name}`} onClick={hasVideo ? onPlay : open}
      >
        <Cover ad={ad} name={name} />
        {hasVideo && <span className="absolute end-2.5 bottom-2.5"><PlayBadge size={18} /></span>}
      </button>
      <button type="button" className="mt-2 flex min-h-12 w-full items-center gap-2 text-start" onClick={open}>
        <span className="min-w-0 flex-1">
          <span className="block truncate leading-snug font-semibold">{name}</span>
          <span className="block truncate text-sm text-muted">
            {ad.clientId ? STATUS_LABEL[status] : 'بدها تكملة'}{ad.product && ` · ${ad.product}`}
          </span>
        </span>
        {ad.clientId && <StatusMark status={status} />}
      </button>
    </li>
  );
}
