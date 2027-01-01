import {
  Archive, ArchiveRestore, Bell, CalendarClock, Copy, Ellipsis, ImageDown, MessageSquareText, Pencil, Send as SendIcon, Trash2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  createSend, duplicateAd, releaseMedia, restoreSend, setArchived, setFollowUpOff, setPlan, setReaction, setStatus,
  snoozeFollowUp, updateAd,
} from '../lib/actions.ts';
import { copyText } from '../lib/clipboard.ts';
import { useData } from '../lib/data.tsx';
import { addDays, formatDate, relativeDay, relativeDayTime } from '../lib/dates.ts';
import { instagramChatUrl } from '../lib/instagram.ts';
import { formatMoney } from '../lib/money.ts';
import { hasAnswer, type Reaction } from '../lib/rules.ts';
import { navigate } from '../lib/router.ts';
import { STATUS_LABEL, STATUSES } from '../lib/status.ts';
import { CHANNEL_LABEL } from '../lib/text.ts';
import type { Ad, Client, SendRecord, Status } from '../lib/types.ts';
import { deleteWithUndo, guard, showToast } from '../lib/ui.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { DealSheet } from '../components/Deals.tsx';
import { CalendarButton, PlanPicker } from '../components/fields.tsx';
import { ChannelIcon } from '../components/icons.tsx';
import { Cover, PlayBadge, PlayerOverlay } from '../components/parts.tsx';
import { StoredImage } from '../components/pickers.tsx';
import { Timeline } from '../components/Timeline.tsx';
import { cx, Empty, MenuSheet, ScreenHeader, Section, Sheet } from '../components/ui.tsx';
import { followUpEvent, plannedEvent, useHasVideo } from './shared.tsx';

export function AdDetail({ id, sendId }: { id: string; sendId: string | null }) {
  const data = useData();
  const ad = data.adById.get(id);
  const hasVideo = useHasVideo(ad?.videoId);
  const [sheet, setSheet] = useState<'menu' | 'play' | null>(null);

  if (!ad) {
    return (
      <main className="page">
        <ScreenHeader title="إعلان" fallback="ads" />
        <Empty title="ما لقينا هالإعلان" body="يمكن انحذف." />
      </main>
    );
  }

  const client = ad.clientId ? data.clientById.get(ad.clientId) : undefined;
  const sends = data.sends.filter((s) => s.adId === id).sort((a, b) => b.createdAt - a.createdAt);
  const send = sends.find((s) => s.id === sendId) ?? sends[0];
  const name = client?.brand ?? (ad.title || 'مسودة');
  const title = ad.title || ad.product;

  return (
    <main className="page pb-[calc(env(safe-area-inset-bottom)+150px)]!">
      <ScreenHeader
        title={client ? '' : 'مسودة'} fallback="ads"
        actions={
          <>
            <button type="button" className="icon-btn" aria-label="تعديل" onClick={() => navigate(client ? `edit/${ad.id}` : `new?draft=${ad.id}`)}>
              <Pencil size={21} />
            </button>
            <button type="button" className="icon-btn" aria-label="خيارات" onClick={() => setSheet('menu')}><Ellipsis size={24} /></button>
          </>
        }
      />

      <button
        type="button" disabled={!hasVideo} onClick={() => setSheet('play')} aria-label={hasVideo ? 'شغّل الفيديو' : undefined}
        className="relative block aspect-[4/5] w-full overflow-hidden rounded-[28px]"
      >
        <Cover ad={ad} name={name} big />
        {hasVideo && <span className="absolute inset-0 grid place-items-center"><PlayBadge size={32} /></span>}
      </button>

      <div className="mt-5">
        {client ? (
          <button type="button" className="block max-w-full text-start" onClick={() => navigate(`client/${client.id}`)}>
            <h2 className="truncate text-[28px] leading-tight font-bold">{client.brand}</h2>
          </button>
        ) : (
          <h2 className="text-[28px] leading-tight font-bold">{name}</h2>
        )}
        <p className="mt-1 text-muted">
          {[title, ad.kind === 'free' ? 'إعلان مجاني' : 'شغل مدفوع', relativeDay(ad.madeAt)].filter(Boolean).join(' · ')}
        </p>
        {ad.archived && <p className="mt-2 text-honey-ink">هالإعلان بالأرشيف.</p>}
        {!IN_CLAUDE && ad.videoId && !hasVideo && <p className="mt-2 text-honey-ink">ملف الفيديو مش موجود على هالجهاز.</p>}
      </div>

      {client && send && <SendPanel key={send.id} ad={ad} client={client} send={send} />}

      {ad.imageIds.length > 0 && (
        <Section title="صور المنتج">
          <div className="scroll-x">
            {ad.imageIds.map((imageId) => <StoredImage key={imageId} id={imageId} className="h-40 w-32 rounded-2xl" />)}
          </div>
        </Section>
      )}

      {(ad.notes || ad.cost !== null) && (
        <Section title="تفاصيل">
          <div className="card grid gap-2 p-4">
            {ad.cost !== null && <p>كلّفني: <span className="font-semibold">{formatMoney(ad.cost, data.settings.currency)}</span></p>}
            {ad.notes && <p dir="auto" className="break-words whitespace-pre-wrap">{ad.notes}</p>}
          </div>
        </Section>
      )}

      {sends.length > 1 && (
        <Section title="كل الإرسالات">
          <ul className="card divide-y divide-line overflow-hidden">
            {sends.map((s) => (
              <li key={s.id} className="flex items-center">
                <button
                  type="button" aria-pressed={s.id === send.id} onClick={() => navigate(`ad/${ad.id}?send=${s.id}`, { replace: true })}
                  className={cx('flex min-h-14 flex-1 items-center gap-3 px-4 text-start', s.id === send.id && 'bg-accent-soft')}
                >
                  <ChannelIcon channel={s.channel} />
                  <span className="flex-1">{formatDate(s.sentAt ?? s.createdAt)}</span>
                  <span className="text-muted">{STATUS_LABEL[s.status]}</span>
                </button>
                <button
                  type="button" className="icon-btn mx-1 text-muted" aria-label="احذف هالإرسال"
                  onClick={() => deleteWithUndo({ kind: 'sends', id: s.id, title: 'تحذف هالإرسال؟', body: 'مع سجله ومسجه.', done: 'انحذف الإرسال' })}
                >
                  <Trash2 size={18} />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {send && <Section title="شو صار لهلا"><Timeline items={send.history} /></Section>}

      <div className="dock">
        {!client ? (
          <button type="button" className="btn btn-main btn-big w-full" onClick={() => navigate(`new?draft=${ad.id}`)}>كمّل البيانات</button>
        ) : send ? (
          <MainAction send={send} client={client} />
        ) : (
          <button
            type="button" className="btn btn-main btn-big w-full"
            onClick={() => void guard(async () => {
              const newSend = await createSend({
                clientId: client.id, adId: ad.id, channel: client.whatsapp ? 'whatsapp' : 'instagram', message: '', plannedAt: null,
              });
              navigate(`send/${newSend}`);
            })}
          >
            جهّز للإرسال
          </button>
        )}
      </div>

      {sheet === 'play' && ad.videoId && <PlayerOverlay videoId={ad.videoId} onClose={() => setSheet(null)} />}
      {sheet === 'menu' && (
        <MenuSheet
          title={name} onClose={() => setSheet(null)}
          items={[
            client && send ? {
              label: 'إرسال جديد لنفس الإعلان', icon: <SendIcon size={20} className="-scale-x-100" />,
              onSelect: () => void guard(async () => {
                const next = await createSend({
                  clientId: client.id, adId: ad.id, channel: send.channel, message: send.message, plannedAt: null,
                });
                navigate(`send/${next}`);
              }),
            } : null,
            {
              label: 'انسخ الإعلان', icon: <Copy size={20} />,
              onSelect: () => void guard(async () => {
                const copy = await duplicateAd(ad.id);
                if (copy) {
                  showToast('انعملت نسخة');
                  navigate(`ad/${copy}`, { replace: true });
                }
              }),
            },
            hasVideo ? {
              label: 'شيل الفيديو من التطبيق', icon: <ImageDown size={20} />,
              onSelect: () => void guard(async () => {
                const { videoId } = ad;
                await updateAd(ad.id, { videoId: null });
                showToast('انشال الفيديو وضل الغلاف', {
                  action: { label: 'تراجع', run: () => void guard(() => updateAd(ad.id, { videoId })) },
                  onClose: () => void guard(() => releaseMedia([videoId])),
                });
              }),
            } : null,
            {
              label: ad.archived ? 'رجّعه من الأرشيف' : 'أرشفة', icon: ad.archived ? <ArchiveRestore size={20} /> : <Archive size={20} />,
              onSelect: () => void guard(async () => {
                await setArchived('ads', ad.id, !ad.archived);
                showToast(ad.archived ? 'رجع من الأرشيف' : 'راح عالأرشيف', {
                  action: { label: 'تراجع', run: () => void guard(() => setArchived('ads', ad.id, ad.archived)) },
                });
              }),
            },
            {
              label: 'حذف', icon: <Trash2 size={20} />, danger: true,
              onSelect: () => deleteWithUndo({
                kind: 'ads', id: ad.id, title: 'تحذف هالإعلان؟', body: `بينحذف مع ${IN_CLAUDE ? 'الغلاف' : 'الفيديو'} والمسج والسجل تبعه. العميل بيضل.`,
                done: 'انحذف الإعلان', onDeleted: () => navigate('ads', { replace: true }),
              }),
            },
          ]}
        />
      )}
    </main>
  );
}

function MainAction({ send, client }: { send: SendRecord; client: Client }) {
  const big = 'btn btn-main btn-big w-full';
  const icon = <SendIcon size={22} className="-scale-x-100" />;
  if (send.step !== 'idle') {
    return <button type="button" className={big} onClick={() => navigate(`send/${send.id}`)}>كمّل الإرسال</button>;
  }
  if (send.status === 'ready' || send.status === 'scheduled') {
    return <button type="button" className={big} onClick={() => navigate(`send/${send.id}`)}>{icon}ابعته هلا</button>;
  }
  if (send.status === 'sent') {
    return <button type="button" className={big} onClick={() => navigate(`send/${send.id}?mode=followup`)}>{icon}تابع معه</button>;
  }
  const whatsapp = send.channel === 'whatsapp' && client.whatsapp;
  return (
    <a className={big} target="_blank" rel="noopener" href={whatsapp ? `https://wa.me/${client.whatsapp}` : instagramChatUrl(client.instagram)}>
      <ChannelIcon channel={whatsapp ? 'whatsapp' : 'instagram'} size={22} />افتح المحادثة
    </a>
  );
}

function SendPanel({ ad, client, send }: { ad: Ad; client: Client; send: SendRecord }) {
  const { settings, deals } = useData();
  const [planning, setPlanning] = useState<number | null | undefined>(undefined);
  const [deal, setDeal] = useState(false);
  const waiting = send.status === 'ready' || send.status === 'scheduled';
  const hasDeal = deals.some((d) => d.clientId === client.id && !d.archived);

  async function pickStatus(status: Status) {
    if (status === send.status) return;
    if (status === 'scheduled') return setPlanning(send.plannedAt);
    const before = await guard(() => setStatus(send.id, status));
    if (!before) return;
    showToast(`الحالة: ${STATUS_LABEL[status]}`, { action: { label: 'تراجع', run: () => void guard(() => restoreSend(before)) } });
    if (status === 'agreed' && !hasDeal) setDeal(true);
  }

  return (
    <>
      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="الحالة">
        {STATUSES.map((status) => (
          <button key={status} type="button" className="chip" aria-pressed={send.status === status} onClick={() => void pickStatus(status)}>
            {STATUS_LABEL[status]}
          </button>
        ))}
      </div>

      {waiting ? (
        <Section title="الموعد" aside={
          <button type="button" className="btn btn-plain -me-3 min-h-11 px-3" onClick={() => setPlanning(send.plannedAt)}>
            {send.plannedAt ? 'غيّره' : 'حدّد موعد'}
          </button>
        }>
          <div className="card flex items-center gap-3 p-4">
            <CalendarClock size={22} className="text-muted" />
            <p className="flex-1">{send.plannedAt ? relativeDayTime(send.plannedAt) : 'بدون موعد'}</p>
          </div>
          {send.plannedAt !== null && <CalendarButton event={plannedEvent(send, client, send.plannedAt)} className="mt-3 w-full" />}
        </Section>
      ) : (
        <Section title="شو صار؟">
          <div className="card divide-y divide-line px-4">
            <Answer
              label="رد عليك؟" value={hasAnswer(send.status)} no="لسا"
              onPick={(value) => react(send, { replied: value })}
            />
            <Answer label="عجبه الإعلان؟" value={send.liked} no="لا" onPick={(value) => react(send, { liked: value === send.liked ? null : value })} />
            <Answer
              label="سأل عن السعر؟" value={send.askedPrice} no="لا"
              onPick={(value) => react(send, { askedPrice: value === send.askedPrice ? null : value })}
            />
          </div>
          {send.askedPrice && !hasDeal && (
            <button type="button" className="btn btn-soft mt-3 w-full" onClick={() => setDeal(true)}>سجّل السعر اللي حكيته</button>
          )}
        </Section>
      )}

      {send.status === 'sent' && settings.followUpEnabled && (
        <Section title="المتابعة" aside={
          <button type="button" className="btn btn-plain -me-3 min-h-11 px-3" onClick={() => void guard(() => setFollowUpOff(send.id, !send.followUpOff))}>
            {send.followUpOff ? 'شغّل التذكير' : 'اطفي التذكير'}
          </button>
        }>
          {send.followUpOff || send.followUpAt === null ? (
            <p className="text-muted">ما في تذكير لهالعميل.</p>
          ) : (
            <>
              <div className="card p-4">
                <p className="flex items-center gap-3"><Bell size={22} className="text-muted" />تابع معه {relativeDay(send.followUpAt)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {([['أجّل يوم', 1], ['3 أيام', 3], ['أسبوع', 7]] as const).map(([label, days]) => (
                    <button
                      key={days} type="button" className="chip"
                      onClick={() => void guard(() => snoozeFollowUp(send.id, addDays(Math.max(Date.now(), send.followUpAt ?? 0), days), days))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <CalendarButton event={followUpEvent(send, client, send.followUpAt)} className="mt-3 w-full" />
            </>
          )}
        </Section>
      )}

      <Section title="المسج" aside={send.message && (
        <button type="button" className="btn btn-plain -me-3 min-h-11 px-3" onClick={() => showToast(copyText(send.message) ? 'انتسخ المسج' : 'ما انتسخ')}>
          <Copy size={18} />نسخ
        </button>
      )}>
        <button type="button" className="card block w-full p-4 text-start" onClick={() => navigate(`send/${send.id}`)}>
          {send.message ? (
            <span dir="auto" className="line-clamp-6 break-words whitespace-pre-wrap">{send.message}</span>
          ) : (
            <span className="flex items-center gap-3 text-muted"><MessageSquareText size={22} />لسا ما في مسج. اضغط وضيفه.</span>
          )}
          <span className="mt-2 flex items-center gap-2 text-sm text-muted"><ChannelIcon channel={send.channel} size={16} />{CHANNEL_LABEL[send.channel]}</span>
        </button>
      </Section>

      {planning !== undefined && (
        <Sheet title="متى بدك تبعته؟" onClose={() => setPlanning(undefined)}>
          <PlanPicker value={planning} onChange={setPlanning} />
          <button
            type="button" className="btn btn-main btn-big mt-6 w-full"
            onClick={() => void guard(async () => {
              if (!waiting) await setStatus(send.id, 'ready');
              await setPlan(send.id, planning);
              setPlanning(undefined);
            })}
          >
            احفظ الموعد
          </button>
        </Sheet>
      )}
      {deal && <DealSheet clientId={ad.clientId!} onClose={() => setDeal(false)} />}
    </>
  );
}

const react = (send: SendRecord, reaction: Reaction) => void guard(() => setReaction(send.id, reaction));

function Answer({ label, value, no, onPick }: { label: ReactNode; value: boolean | null; no: string; onPick: (value: boolean) => void }) {
  return (
    <div role="group" aria-label={String(label)} className="flex min-h-16 items-center gap-2">
      <span className="flex-1 font-medium">{label}</span>
      <button type="button" className="chip min-w-16" aria-pressed={value === true} onClick={() => onPick(true)}>آه</button>
      <button
        type="button" aria-pressed={value === false} onClick={() => onPick(false)}
        className={cx('chip min-w-16', value === false && 'bg-line! text-ink!')}
      >
        {no}
      </button>
    </div>
  );
}
