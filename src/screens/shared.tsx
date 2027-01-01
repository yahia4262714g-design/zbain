import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db.ts';
import type { CalendarEvent } from '../lib/ics.ts';
import { formatPhone } from '../lib/phone.ts';
import type { Client, SendRecord } from '../lib/types.ts';

const contact = (client: Client) =>
  [client.whatsapp && `واتساب: ${formatPhone(client.whatsapp)}`, `انستغرام: @${client.instagram}`].filter(Boolean).join('\n');

/** A message sent late at night should not ring at night, so move the alert to the morning. */
function awakeTime(time: number): number {
  const date = new Date(time);
  if (date.getHours() < 9 || date.getHours() >= 21) date.setHours(11, 0, 0, 0);
  return date.getTime();
}

export const followUpEvent = (send: SendRecord, client: Client, at: number): CalendarEvent => ({
  id: `${send.id}-f${send.followUpCount}`,
  title: `تابع مع ${client.brand}`,
  details: contact(client),
  start: awakeTime(at),
});

export const plannedEvent = (send: SendRecord, client: Client, at: number): CalendarEvent => ({
  id: `${send.id}-p`,
  title: `ابعت إعلان ${client.brand}`,
  details: contact(client),
  start: at,
});

/** True when the video file is really on this phone. After a partial restore it can be missing. */
export function useHasVideo(videoId: string | null | undefined): boolean {
  return useLiveQuery(async () => (videoId ? (await db.media.where('id').equals(videoId).count()) > 0 : false), [videoId]) ?? false;
}
