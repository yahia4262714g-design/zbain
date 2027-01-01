import { ChevronLeft, CloudUpload } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { answerNotYet, answerSent } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { addDays, dayDiff, endOfDay, formatTime, relativeDay, startOfDay } from '../lib/dates.ts';
import { navigate } from '../lib/router.ts';
import { buildToday } from '../lib/rules.ts';
import { updateSettings } from '../lib/settings.ts';
import { countGroups, GROUP_LABEL, type StatusGroup } from '../lib/status.ts';
import type { SendRecord } from '../lib/types.ts';
import { guard, showToast } from '../lib/ui.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { ChannelIcon, Growth } from '../components/icons.tsx';
import { Cover, Thumb } from '../components/parts.tsx';
import { Empty, Section, TabTitle } from '../components/ui.tsx';

/** Re-render when the app comes back or the minute changes, so "today" is never yesterday. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && setNow(Date.now());
    document.addEventListener('visibilitychange', tick);
    const timer = setInterval(tick, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', tick);
      clearInterval(timer);
    };
  }, []);
  return now;
}

const COUNTERS: StatusGroup[] = ['ready', 'sent', 'replied', 'agreed'];
const BACKUP_DAYS = 14;

export function Today() {
  const data = useData();
  const now = useNow();
  const { settings } = data;
  const lists = buildToday(data.activeSends, settings, startOfDay(now), endOfDay(now));
  const counts = countGroups(data.activeAds.filter((ad) => ad.clientId), data.latest);
  const drafts = data.activeAds.filter((ad) => !ad.clientId);
  const date = new Intl.DateTimeFormat('ar-PS-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);

  const queue = [...lists.late, ...lists.today, ...lists.followUps];
  const [next, ...rest] = queue;
  const restOf = (list: SendRecord[]) => list.filter((send) => rest.includes(send));

  const lastSafe = settings.lastBackupAt ?? settings.firstUseAt;
  const backupDue =
    !IN_CLAUDE && data.ads.length > 0 && dayDiff(lastSafe, now) >= BACKUP_DAYS &&
    (settings.backupSnoozedUntil === null || settings.backupSnoozedUntil <= now);

  if (!data.ads.length && !data.clients.length) {
    return (
      <main className="page">
        <TabTitle title="اليوم" sub={date} />
        <Empty
          art={<Growth stage={4} size={132} />}
          title="ابدأ بأول إعلان مجاني"
          body="سجّل الإعلان والبراند والمسج، والتطبيق بيذكّرك مين لازم تبعتله ومين لازم تتابع معه."
          action={<button type="button" className="btn btn-main btn-big w-full" onClick={() => navigate('new')}>ضيف أول إعلان</button>}
        />
      </main>
    );
  }

  return (
    <main className="page">
      <TabTitle title="اليوم" sub={date} />

      {lists.unanswered.map((send) => <Unanswered key={send.id} send={send} />)}

      <ul className="card mb-6 grid grid-cols-4 py-1" aria-label="ملخص">
        {COUNTERS.map((group) => (
          <li key={group} className="border-line not-last:border-e">
            <button type="button" className="flex min-h-[70px] w-full flex-col items-center justify-center" onClick={() => navigate(`ads?f=${group}`)}>
              <span className="text-2xl leading-tight font-bold tabular-nums">{counts[group]}</span>
              <span className="text-sm text-muted">{GROUP_LABEL[group]}</span>
            </button>
          </li>
        ))}
      </ul>

      {next ? <NextCard send={next} followup={lists.followUps.includes(next)} now={now} /> : (
        <div className="card flex flex-col items-center px-6 py-9 text-center">
          <Growth stage={3} size={72} />
          <h2 className="mt-3 text-xl font-semibold">ما في إشي مستعجل اليوم</h2>
          <p className="mt-1 text-muted">{lists.ready.length ? 'عندك إعلانات جاهزة، ابعت واحد منها.' : 'وقت مناسب لإعلان مجاني جديد.'}</p>
          {!lists.ready.length && (
            <button type="button" className="btn btn-main mt-5 px-8" onClick={() => navigate('new')}>ضيف إعلان</button>
          )}
        </div>
      )}

      <List title="متأخرين" sends={restOf(lists.late)} sub={(s) => `كان لازم ${relativeDay(s.plannedAt ?? now, now)}`} warn />
      <List title="لليوم" sends={restOf(lists.today)} sub={(s) => `الساعة ${formatTime(s.plannedAt ?? now)}`} />
      <List title="لازم تتابع معهم" sends={restOf(lists.followUps)} sub={(s) => `انبعت ${relativeDay(s.lastTouchAt ?? now, now)} وما رد`} followup />
      <List title="جاهزين بدون موعد" sends={lists.ready} sub={(s) => data.adById.get(s.adId)?.product || 'إعلان مجاني'} />

      {drafts.length > 0 && (
        <button type="button" className="card mt-6 flex min-h-16 w-full items-center gap-3 px-4 text-start" onClick={() => navigate('ads?f=draft')}>
          <span className="flex-1 font-medium">{drafts.length === 1 ? 'مسودة وحدة بدها تكملة' : `${drafts.length} مسودات بدها تكملة`}</span>
          <ChevronLeft size={20} className="text-muted" />
        </button>
      )}

      {backupDue && (
        <section className="mt-6 rounded-[22px] bg-honey-soft p-5 text-honey-ink">
          <h2 className="flex items-center gap-2 font-semibold"><CloudUpload size={22} />وقت النسخة الاحتياطية</h2>
          <p className="mt-1">بياناتك على هالآيفون بس. إذا انحذف التطبيق بتروح كلها.</p>
          <div className="mt-4 flex gap-2">
            <button type="button" className="btn bg-honey text-[#2e1f02]" onClick={() => navigate('backup')}>اعمل نسخة</button>
            <button type="button" className="btn" onClick={() => void guard(() => updateSettings({ backupSnoozedUntil: addDays(now, 2) }))}>بعد يومين</button>
          </div>
        </section>
      )}
    </main>
  );
}

const openSend = (send: SendRecord, followup: boolean) => navigate(`send/${send.id}${followup ? '?mode=followup' : ''}`);

function NextCard({ send, followup, now }: { send: SendRecord; followup: boolean; now: number }) {
  const data = useData();
  const ad = data.adById.get(send.adId)!;
  const client = data.clientById.get(send.clientId)!;
  const late = !followup && (send.plannedAt ?? now) < startOfDay(now);
  const when = followup
    ? `انبعت ${relativeDay(send.lastTouchAt ?? now, now)} وما رد`
    : late ? `كان لازم ينبعت ${relativeDay(send.plannedAt ?? now, now)}` : `اليوم ${formatTime(send.plannedAt ?? now)}`;
  return (
    <section aria-label="التالي" className="card overflow-hidden">
      <button type="button" className="relative block aspect-[5/4] w-full text-start" onClick={() => navigate(`ad/${ad.id}`)} aria-label={`إعلان ${client.brand}`}>
        <Cover ad={ad} name={client.brand} big />
        <span className={`absolute start-4 top-4 rounded-full px-3.5 py-1.5 text-sm font-semibold bg-surface shadow-sm ${late || followup ? 'text-honey-ink' : 'text-accent-ink'}`}>
          {followup ? 'متابعة' : late ? 'متأخر' : 'لليوم'}
        </span>
      </button>
      <div className="p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-2 text-2xl leading-tight font-bold break-words">{client.brand}</h2>
            <p className="mt-0.5 truncate text-muted">{when}</p>
          </div>
          <span className="text-muted"><ChannelIcon channel={send.channel} size={24} /></span>
        </div>
        <button type="button" className="btn btn-main btn-big mt-4 w-full" onClick={() => openSend(send, followup)}>
          {followup ? 'تابع معه' : 'ابعته هلا'}
        </button>
      </div>
    </section>
  );
}

function List({ title, sends, sub, warn, followup = false }: {
  title: string; sends: SendRecord[]; sub: (send: SendRecord) => ReactNode; warn?: boolean; followup?: boolean;
}) {
  const data = useData();
  if (!sends.length) return null;
  return (
    <Section title={title} aside={<span className="text-muted tabular-nums">{sends.length}</span>}>
      <ul className="card divide-y divide-line overflow-hidden">
        {sends.map((send) => {
          const ad = data.adById.get(send.adId)!;
          const client = data.clientById.get(send.clientId)!;
          return (
            <li key={send.id}>
              <button type="button" className="flex w-full items-center gap-4 p-3 text-start active:bg-sunken" onClick={() => openSend(send, followup)}>
                <Thumb ad={ad} name={client.brand} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">{client.brand}</span>
                  <span className={`block truncate text-[15px] ${warn ? 'text-honey-ink' : 'text-muted'}`}>{sub(send)}</span>
                </span>
                <span className="pe-2 text-muted"><ChannelIcon channel={send.channel} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Shown after coming back, also when iOS closed the app in between. */
function Unanswered({ send }: { send: SendRecord }) {
  const data = useData();
  const client = data.clientById.get(send.clientId);
  return (
    <section className="mb-4 rounded-[22px] bg-honey-soft p-4 text-honey-ink" data-testid="unanswered">
      <button type="button" className="block w-full text-start" onClick={() => navigate(`send/${send.id}`)}>
        <h2 className="text-lg font-semibold">انبعت لـ{client?.brand}؟</h2>
        <p className="text-[15px]">فتحت المحادثة {relativeDay(send.stepAt ?? Date.now())} {formatTime(send.stepAt ?? Date.now())}</p>
      </button>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn bg-honey text-[#2e1f02]" onClick={() => void guard(async () => {
          await answerSent(send.id);
          showToast('تمام، انسجّل');
        })}>آه</button>
        <button type="button" className="btn bg-surface/60" onClick={() => void guard(() => answerNotYet(send.id))}>لسا</button>
        <button type="button" className="btn bg-surface/60" onClick={() => navigate(`send/${send.id}`)}>كمّل</button>
      </div>
    </section>
  );
}
