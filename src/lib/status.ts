import type { Ad, SendRecord, Status } from './types.ts';

export const STATUSES: Status[] = ['ready', 'scheduled', 'sent', 'replied', 'interested', 'agreed', 'rejected'];

export const STATUS_LABEL: Record<Status, string> = {
  ready: 'جاهز',
  scheduled: 'مجدول',
  sent: 'انبعت',
  replied: 'رد',
  interested: 'مهتم',
  agreed: 'اتفقنا',
  rejected: 'رفض',
};

/** How far the relationship has grown. Drives the small plant mark. */
export const STATUS_STAGE: Record<Status, number> = {
  ready: 0,
  scheduled: 0,
  sent: 1,
  replied: 2,
  interested: 3,
  agreed: 4,
  rejected: -1,
};

export type StatusGroup = 'ready' | 'sent' | 'replied' | 'agreed' | 'rejected';

export const GROUP_LABEL: Record<StatusGroup, string> = {
  ready: 'جاهز',
  sent: 'انبعت',
  replied: 'رد',
  agreed: 'اتفقنا',
  rejected: 'رفض',
};

export function groupOf(status: Status): StatusGroup {
  if (status === 'scheduled') return 'ready';
  if (status === 'interested') return 'replied';
  return status;
}

/** Newest send of each ad. */
export function latestSendByAd(sends: SendRecord[]): Map<string, SendRecord> {
  const map = new Map<string, SendRecord>();
  for (const send of sends) {
    const current = map.get(send.adId);
    if (!current || send.createdAt > current.createdAt) map.set(send.adId, send);
  }
  return map;
}

/**
 * The send that best describes where a client stands: the latest one the client really got.
 * A newer ad that is still waiting must not make an agreed client look like a new one.
 */
export function leadingSend(sends: SendRecord[]): SendRecord | null {
  const waiting = (send: SendRecord) => send.status === 'ready' || send.status === 'scheduled';
  let best: SendRecord | null = null;
  for (const send of sends) {
    const better = !best || (waiting(send) === waiting(best) ? send.updatedAt > best.updatedAt : waiting(best));
    if (better) best = send;
  }
  return best;
}

export function countGroups(ads: Ad[], latest: Map<string, SendRecord>): Record<StatusGroup, number> {
  const counts: Record<StatusGroup, number> = { ready: 0, sent: 0, replied: 0, agreed: 0, rejected: 0 };
  for (const ad of ads) counts[groupOf(latest.get(ad.id)?.status ?? 'ready')] += 1;
  return counts;
}
