import { addDays } from './dates.ts';
import { STATUS_LABEL } from './status.ts';
import type { HistoryItem, HistoryType, SendRecord, Settings, Status } from './types.ts';

/** Pure rules for a send record. Every function returns the fields to change, so they are easy to test. */
export type SendPatch = Partial<SendRecord>;

const log = (send: SendRecord, at: number, type: HistoryType, text: string, detail?: string): HistoryItem[] => [
  ...send.history,
  detail ? { at, type, text, detail } : { at, type, text },
];

const nextFollowUp = (settings: Pick<Settings, 'followUpDays'>, from: number) => addDays(from, settings.followUpDays);

const HAS_ANSWER: Status[] = ['replied', 'interested', 'agreed', 'rejected'];
export const hasAnswer = (status: Status) => HAS_ANSWER.includes(status);

export function changeStatus(send: SendRecord, status: Status, settings: Settings, now: number): SendPatch {
  if (status === send.status) return {};
  const patch: SendPatch = { status, step: 'idle', stepAt: null };
  if (status === 'ready') patch.plannedAt = null;
  if (status === 'sent') {
    patch.sentAt = send.sentAt ?? now;
    patch.lastTouchAt = send.lastTouchAt ?? now;
    patch.followUpAt = nextFollowUp(settings, patch.lastTouchAt);
    patch.followUpManual = false;
    patch.repliedAt = null;
  }
  if (hasAnswer(status)) {
    patch.repliedAt = send.repliedAt ?? now;
    patch.followUpAt = null;
    patch.followUpManual = false;
  }
  patch.history = log(send, now, 'status', `الحالة صارت: ${STATUS_LABEL[status]}`);
  return patch;
}

/** The user answered "yes, it was sent". */
export function confirmSent(send: SendRecord, settings: Settings, now: number): SendPatch {
  const base: SendPatch = {
    step: 'idle',
    stepAt: null,
    lastTouchAt: now,
    followUpManual: false,
  };
  if (send.stepMode === 'followup') {
    const count = send.followUpCount + 1;
    return {
      ...base,
      followUpCount: count,
      followUpAt: hasAnswer(send.status) ? null : nextFollowUp(settings, now),
      followUpMessage: '',
      history: log(
        send, now, 'followup', count === 1 ? 'انبعتت متابعة' : `انبعتت متابعة رقم ${count}`, send.followUpMessage,
      ),
    };
  }
  return {
    ...base,
    sentAt: now,
    status: hasAnswer(send.status) ? send.status : 'sent',
    followUpAt: hasAnswer(send.status) ? null : nextFollowUp(settings, now),
    history: log(
      send, now, 'sent', send.channel === 'whatsapp' ? 'انبعت على واتساب' : 'انبعت على انستغرام', send.message,
    ),
  };
}

export type Reaction = { replied: boolean } | { liked: boolean | null } | { askedPrice: boolean | null };

/** What happened after sending. Each answer also moves the status forward, never backward past a deal. */
export function react(send: SendRecord, reaction: Reaction, settings: Settings, now: number): SendPatch {
  if ('replied' in reaction) return changeStatus(send, reaction.replied ? 'replied' : 'sent', settings, now);

  const patch: SendPatch = {};
  let text = '';
  let positive = false;
  let answered = false;
  if ('liked' in reaction) {
    patch.liked = reaction.liked;
    text = reaction.liked === null ? 'لسا ما حكى رأيه' : reaction.liked ? 'عجبه الإعلان' : 'ما عجبه الإعلان';
    positive = reaction.liked === true;
    answered = reaction.liked !== null;
  } else {
    patch.askedPrice = reaction.askedPrice;
    text = reaction.askedPrice ? 'سأل عن السعر' : 'ما سأل عن السعر';
    positive = reaction.askedPrice === true;
    answered = reaction.askedPrice === true;
  }

  const early: Status[] = ['ready', 'scheduled', 'sent'];
  let target: Status | null = null;
  if (positive && (early.includes(send.status) || send.status === 'replied')) target = 'interested';
  else if (answered && early.includes(send.status)) target = 'replied';

  const history: HistoryItem[] = [...send.history, { at: now, type: 'askedPrice' in reaction ? 'price' : 'liked', text }];
  if (!target) return { ...patch, history };
  return { ...changeStatus({ ...send, history }, target, settings, now), ...patch };
}

export function planFor(send: SendRecord, plannedAt: number | null, now: number, label: string): SendPatch {
  const waiting = send.status === 'ready' || send.status === 'scheduled';
  return {
    plannedAt,
    ...(waiting ? { status: plannedAt ? ('scheduled' as const) : ('ready' as const) } : {}),
    history: log(send, now, 'planned', plannedAt ? `تحدّد الموعد: ${label}` : 'انشال الموعد'),
  };
}

export interface TodayLists {
  late: SendRecord[];
  today: SendRecord[];
  followUps: SendRecord[];
  ready: SendRecord[];
  unanswered: SendRecord[];
}

export function buildToday(sends: SendRecord[], settings: Settings, dayStart: number, dayEnd: number): TodayLists {
  const lists: TodayLists = { late: [], today: [], followUps: [], ready: [], unanswered: [] };
  for (const send of sends) {
    // Left the app to send, but never told us whether it was sent.
    if (send.step !== 'idle') lists.unanswered.push(send);
    else if (send.status === 'scheduled' && send.plannedAt !== null) {
      if (send.plannedAt < dayStart) lists.late.push(send);
      else if (send.plannedAt <= dayEnd) lists.today.push(send);
    } else if (send.status === 'ready') lists.ready.push(send);
    else if (
      send.status === 'sent' && settings.followUpEnabled && !send.followUpOff &&
      send.followUpAt !== null && send.followUpAt <= dayEnd
    ) lists.followUps.push(send);
  }
  const byPlan = (a: SendRecord, b: SendRecord) => (a.plannedAt ?? 0) - (b.plannedAt ?? 0);
  lists.late.sort(byPlan);
  lists.today.sort(byPlan);
  lists.followUps.sort((a, b) => (a.followUpAt ?? 0) - (b.followUpAt ?? 0));
  lists.ready.sort((a, b) => a.createdAt - b.createdAt);
  lists.unanswered.sort((a, b) => (b.stepAt ?? 0) - (a.stepAt ?? 0));
  return lists;
}

/** When the default days change, move every open follow-up the user did not set by hand. */
export function recalcFollowUp(send: SendRecord, settings: Pick<Settings, 'followUpDays'>): number | null {
  if (send.status !== 'sent' || send.followUpManual || send.lastTouchAt === null) return send.followUpAt;
  return nextFollowUp(settings, send.lastTouchAt);
}
