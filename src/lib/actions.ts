import { db, newId } from './db.ts';
import { countDays, relativeDayTime } from './dates.ts';
import { local } from './local.ts';
import { deleteMedia, forgetUrls } from './media.ts';
import { changeStatus, confirmSent, planFor, react, recalcFollowUp, type Reaction, type SendPatch } from './rules.ts';
import { getSettings, updateSettings } from './settings.ts';
import { askForPersistence } from './storage.ts';
import { CHANNEL_LABEL } from './text.ts';
import type {
  Ad, Channel, Client, Deal, HistoryItem, SendRecord, SendStep, Status, TemplateKind,
} from './types.ts';

const base = () => {
  const now = Date.now();
  return { id: newId(), createdAt: now, updatedAt: now, archived: false, deletedAt: null };
};

// ---------- Clients ----------

export type ClientInput = Pick<Client, 'brand' | 'instagram' | 'whatsapp' | 'notes' | 'logoId'>;

export async function findClientByInstagram(instagram: string, exceptId?: string) {
  const found = await db.clients.where('instagram').equals(instagram).toArray();
  return found.find((c) => !c.deletedAt && c.id !== exceptId) ?? null;
}

export async function createClient(input: ClientInput): Promise<string> {
  const client: Client = { ...base(), ...input };
  await db.clients.add(client);
  void askForPersistence();
  return client.id;
}

export const updateClient = (id: string, patch: Partial<Client>) =>
  db.clients.update(id, { ...patch, updatedAt: Date.now() });

export async function duplicateClient(id: string): Promise<string | null> {
  const client = await db.clients.get(id);
  if (!client) return null;
  const copy: Client = { ...client, ...base(), brand: `${client.brand} (نسخة)` };
  await db.clients.add(copy);
  return copy.id;
}

// ---------- Ads ----------

export type AdInput = Pick<
  Ad, 'clientId' | 'title' | 'product' | 'kind' | 'madeAt' | 'cost' | 'notes' | 'videoId' | 'coverId' | 'imageIds'
>;

export async function createAd(input: AdInput): Promise<string> {
  const ad: Ad = { ...base(), ...input };
  await db.ads.add(ad);
  void askForPersistence();
  return ad.id;
}

export const updateAd = (id: string, patch: Partial<Ad>) => db.ads.update(id, { ...patch, updatedAt: Date.now() });

export async function duplicateAd(id: string): Promise<string | null> {
  const ad = await db.ads.get(id);
  if (!ad) return null;
  const copy: Ad = { ...ad, ...base(), title: ad.title ? `${ad.title} (نسخة)` : '' };
  await db.ads.add(copy);
  if (copy.clientId) {
    const sends = await db.sends.where('adId').equals(id).toArray();
    const last = sends.filter((s) => !s.deletedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
    await createSend({
      clientId: copy.clientId,
      adId: copy.id,
      channel: last?.channel ?? 'whatsapp',
      message: last?.message ?? '',
      plannedAt: null,
    });
  }
  return copy.id;
}

// ---------- Sends ----------

export interface SendInput {
  clientId: string;
  adId: string;
  channel: Channel;
  message: string;
  plannedAt: number | null;
}

export async function createSend(input: SendInput): Promise<string> {
  const now = Date.now();
  const history: HistoryItem[] = [{ at: now, type: 'created', text: 'انضاف للتطبيق' }];
  if (input.plannedAt) history.push({ at: now, type: 'planned', text: `تحدّد الموعد: ${relativeDayTime(input.plannedAt)}` });
  const send: SendRecord = {
    ...base(),
    ...input,
    status: input.plannedAt ? 'scheduled' : 'ready',
    sentAt: null,
    repliedAt: null,
    liked: null,
    askedPrice: null,
    followUpMessage: '',
    step: 'idle',
    stepAt: null,
    stepMode: 'first',
    followUpAt: null,
    followUpManual: false,
    followUpOff: false,
    followUpCount: 0,
    lastTouchAt: null,
    history,
  };
  await db.sends.add(send);
  return send.id;
}

/** Read, compute and write in one transaction so two quick taps never overwrite each other. */
async function patchSend(id: string, build: (send: SendRecord) => SendPatch | Promise<SendPatch>): Promise<SendRecord | null> {
  return db.transaction('rw', db.sends, db.settings, async () => {
    const before = await db.sends.get(id);
    if (!before) return null;
    const patch = await build(before);
    if (Object.keys(patch).length) await db.sends.put({ ...before, ...patch, updatedAt: Date.now() });
    return before;
  });
}

/** Put back an earlier copy of a send. Used by the undo button. */
export const restoreSend = (before: SendRecord) => db.sends.put({ ...before, updatedAt: Date.now() });

export const setStatus = (id: string, status: Status) =>
  patchSend(id, async (send) => changeStatus(send, status, await getSettings(), Date.now()));

export const setReaction = (id: string, reaction: Reaction) =>
  patchSend(id, async (send) => react(send, reaction, await getSettings(), Date.now()));

export const setPlan = (id: string, plannedAt: number | null) =>
  patchSend(id, (send) => planFor(send, plannedAt, Date.now(), plannedAt ? relativeDayTime(plannedAt) : ''));

export const setChannel = (id: string, channel: Channel) =>
  patchSend(id, (send) =>
    send.channel === channel
      ? {}
      : {
          channel,
          history: [...send.history, { at: Date.now(), type: 'channel', text: `القناة صارت: ${CHANNEL_LABEL[channel]}` }],
        },
  );

export const setMessage = (id: string, message: string) =>
  patchSend(id, (send) => {
    if (send.message === message) return {};
    const now = Date.now();
    const last = send.history.at(-1);
    // Typing saves often. Keep one line in the timeline for one editing session.
    const sameSession = last?.type === 'message' && now - last.at < 10 * 60_000;
    return {
      message,
      history: sameSession
        ? [...send.history.slice(0, -1), { ...last, at: now }]
        : [...send.history, { at: now, type: 'message', text: 'تعدّل المسج' }],
    };
  });

export const setFollowUpMessage = (id: string, followUpMessage: string) => patchSend(id, () => ({ followUpMessage }));

export const snoozeFollowUp = (id: string, followUpAt: number, days: number) =>
  patchSend(id, (send) => ({
    followUpAt,
    followUpManual: true,
    followUpOff: false,
    history: [...send.history, { at: Date.now(), type: 'snoozed', text: `تأجّلت المتابعة ${countDays(days)}` }],
  }));

export const setFollowUpOff = (id: string, off: boolean) =>
  patchSend(id, async (send) => ({
    followUpOff: off,
    followUpAt: off ? send.followUpAt : recalcFollowUp({ ...send, followUpManual: false }, await getSettings()),
    history: [
      ...send.history,
      { at: Date.now(), type: 'snoozed', text: off ? 'انطفى تذكير المتابعة' : 'اشتغل تذكير المتابعة' },
    ],
  }));

const PENDING_KEY = 'pendingSend';
type Pending = { id: string; step: SendStep; mode: 'first' | 'followup'; at: number };

/**
 * Called inside the tap that leaves the app. The local copy is written immediately, because iOS may
 * freeze the page before the database write finishes. resumePendingStep() repairs that on return.
 */
export function markStep(id: string, step: SendStep, mode: 'first' | 'followup') {
  const at = Date.now();
  local.set(PENDING_KEY, JSON.stringify({ id, step, mode, at } satisfies Pending));
  return patchSend(id, (send) => stepPatch(send, step, mode, at));
}

const stepPatch = (send: SendRecord, step: SendStep, mode: 'first' | 'followup', at: number): SendPatch => ({
  step,
  stepMode: mode,
  stepAt: at,
  history:
    step === 'opened'
      ? [...send.history, { at, type: 'opened', text: `انفتحت المحادثة على ${CHANNEL_LABEL[send.channel]}` }]
      : step === 'shared'
        ? [...send.history, { at, type: 'shared', text: 'تشارك الفيديو' }]
        : send.history,
});

export async function resumePendingStep(): Promise<void> {
  const raw = local.get(PENDING_KEY);
  if (!raw) return;
  try {
    const pending = JSON.parse(raw) as Pending;
    await patchSend(pending.id, (send) =>
      // Any write after the tap means the step was saved, or already answered.
      send.updatedAt >= pending.at
        ? {}
        : stepPatch(send, pending.step, pending.mode, pending.at),
    );
  } catch {
    local.remove(PENDING_KEY);
  }
}

export function answerSent(id: string) {
  local.remove(PENDING_KEY);
  return patchSend(id, async (send) => confirmSent(send, await getSettings(), Date.now()));
}

export function answerNotYet(id: string) {
  local.remove(PENDING_KEY);
  return patchSend(id, () => ({ step: 'idle', stepAt: null }));
}

// ---------- Money ----------

export type DealInput = Pick<Deal, 'title' | 'price' | 'agreed'>;

export async function createDeal(clientId: string, input: DealInput): Promise<string> {
  const deal: Deal = { ...base(), clientId, ...input, payments: [] };
  await db.deals.add(deal);
  return deal.id;
}

export const updateDeal = (id: string, patch: Partial<Deal>) => db.deals.update(id, { ...patch, updatedAt: Date.now() });

export async function addPayment(dealId: string, amount: number) {
  await db.transaction('rw', db.deals, async () => {
    const deal = await db.deals.get(dealId);
    if (!deal) return;
    await updateDeal(dealId, { payments: [...deal.payments, { id: newId(), at: Date.now(), amount }] });
  });
}

export async function removePayment(dealId: string, paymentId: string) {
  await db.transaction('rw', db.deals, async () => {
    const deal = await db.deals.get(dealId);
    if (deal) await updateDeal(dealId, { payments: deal.payments.filter((p) => p.id !== paymentId) });
  });
}

export async function duplicateDeal(id: string) {
  const deal = await db.deals.get(id);
  if (deal) await db.deals.add({ ...deal, ...base(), payments: [] });
}

// ---------- Templates ----------

export async function saveTemplate(id: string | null, input: { name: string; kind: TemplateKind; body: string }) {
  if (id) await db.templates.update(id, { ...input, updatedAt: Date.now() });
  else await db.templates.add({ ...base(), ...input });
}

const STARTER_TEMPLATES: { name: string; kind: TemplateKind; body: string }[] = [
  {
    name: 'أول مسج',
    kind: 'first',
    body: 'مرحبا {brand} 👋\nحبيت شغلكم، فعملتلكم إعلان فيديو مجاني لـ{product}.\nهو هدية بدون أي التزام 🎬\nشو رأيكم فيه؟',
  },
  {
    name: 'متابعة',
    kind: 'followup',
    body: 'مرحبا {brand} 🌿\nبس بتأكد إنه الإعلان وصلكم.\nشو رأيكم فيه؟ إذا بدكم أي تعديل أنا جاهز.',
  },
  {
    name: 'رد على السعر',
    kind: 'price',
    body: 'أهلا {brand} 🙏\nالسعر بيعتمد على عدد الفيديوهات ومدتها.\nكم فيديو بتحتاجوا بالشهر؟ وبعطيكم عرض يناسبكم.',
  },
];

// ---------- Archive, delete, undo ----------

export type Kind = 'clients' | 'ads' | 'sends' | 'deals' | 'templates';

export const setArchived = (kind: Kind, id: string, archived: boolean) =>
  (db[kind] as typeof db.clients).update(id, { archived, updatedAt: Date.now() });

/** Hide the record and everything that belongs to it. Returns the function that brings it all back. */
export async function softDelete(kind: Kind, id: string): Promise<() => Promise<void>> {
  const at = Date.now();
  const touched: [Kind, string][] = [[kind, id]];
  await db.transaction('rw', [db.clients, db.ads, db.sends, db.deals, db.templates], async () => {
    const collect = async (table: 'ads' | 'sends' | 'deals', index: string, value: string) => {
      const rows = (await db[table].where(index).equals(value).toArray()) as { id: string; deletedAt: number | null }[];
      for (const row of rows) if (!row.deletedAt) touched.push([table, row.id]);
    };
    if (kind === 'clients') {
      await collect('ads', 'clientId', id);
      await collect('sends', 'clientId', id);
      await collect('deals', 'clientId', id);
    }
    if (kind === 'ads') await collect('sends', 'adId', id);
    for (const [table, rowId] of touched) await (db[table] as typeof db.clients).update(rowId, { deletedAt: at });
  });
  return async () => {
    await db.transaction('rw', [db.clients, db.ads, db.sends, db.deals, db.templates], async () => {
      for (const [table, rowId] of touched) await (db[table] as typeof db.clients).update(rowId, { deletedAt: null });
    });
  };
}

const mediaOf = (row: Partial<Client & Ad>) =>
  [row.logoId, row.videoId, row.coverId, ...(row.imageIds ?? [])].filter((id): id is string => Boolean(id));

async function usedMedia(): Promise<Set<string>> {
  const rows = [...(await db.clients.toArray()), ...(await db.ads.toArray())];
  return new Set(rows.flatMap((row) => mediaOf(row as Partial<Client & Ad>)));
}

/** Really remove what was deleted before `cutoff`, together with its files. */
export async function purgeDeleted(cutoff: number) {
  const removed: string[] = [];
  await db.transaction('rw', [db.clients, db.ads, db.sends, db.deals, db.templates, db.media, db.files], async () => {
    const candidates: string[] = [];
    for (const kind of ['clients', 'ads', 'sends', 'deals', 'templates'] as const) {
      const table = db[kind] as typeof db.clients;
      const gone = (await table.toArray()).filter((row) => row.deletedAt !== null && row.deletedAt <= cutoff);
      candidates.push(...gone.flatMap((row) => mediaOf(row)));
      if (gone.length) await table.bulkDelete(gone.map((row) => row.id));
    }
    if (!candidates.length) return;
    // A duplicated ad shares its files with the original, so keep what is still in use.
    const used = await usedMedia();
    removed.push(...candidates.filter((id) => !used.has(id)));
    await deleteMedia(removed);
  });
  forgetUrls(removed);
}

/** Free files that lost their ad, for example when iOS closed the app in the middle of saving. */
async function removeOrphanMedia() {
  const used = await usedMedia();
  const keys = (await db.media.toCollection().primaryKeys()) as string[];
  for (const key of keys.filter((k) => !used.has(k))) {
    const media = await db.media.get(key);
    if (media && media.createdAt < Date.now() - 60 * 60_000) {
      await deleteMedia([key]);
      forgetUrls([key]);
    }
  }
}

/** Delete files that were replaced, unless a duplicated ad still uses them. */
export async function releaseMedia(ids: (string | null)[]) {
  const used = await usedMedia();
  const list = ids.filter((id): id is string => id !== null && !used.has(id));
  await deleteMedia(list);
  forgetUrls(list);
}

// ---------- Settings with side effects ----------

export async function changeFollowUpDays(days: number) {
  await updateSettings({ followUpDays: days });
  await db.transaction('rw', db.sends, async () => {
    await db.sends.toCollection().modify((send) => {
      send.followUpAt = recalcFollowUp(send, { followUpDays: days });
    });
  });
}

/** First start: remember the date for the backup reminder and add the starter templates once. */
export async function prepareApp() {
  await db.transaction('rw', db.settings, db.templates, async () => {
    if (await db.settings.get('main')) return;
    await db.settings.put({ ...(await getSettings()), firstUseAt: Date.now() });
    const now = Date.now();
    await db.templates.bulkAdd(STARTER_TEMPLATES.map((t, i) => ({ ...base(), ...t, createdAt: now + i, updatedAt: now + i })));
  });
  await resumePendingStep();
  await purgeDeleted(Date.now() - 60_000);
  await removeOrphanMedia();
}
