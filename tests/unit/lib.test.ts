import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, countDays, defaultTimeOn, endOfDay, fromInputs, relativeDay, startOfDay } from '../../src/lib/dates.ts';
import { parseAmount } from '../../src/lib/digits.ts';
import { buildIcs } from '../../src/lib/ics.ts';
import { cleanInstagram } from '../../src/lib/instagram.ts';
import { normalizePhone, swapPalestinianCode } from '../../src/lib/phone.ts';
import { buildToday, changeStatus, confirmSent, planFor, react, recalcFollowUp } from '../../src/lib/rules.ts';
import { buildAiRequest, countChars, fillTemplate, searchKey } from '../../src/lib/text.ts';
import type { SendRecord, Settings } from '../../src/lib/types.ts';
import { crc32, readEntry, readZip, writeZip } from '../../src/lib/zip.ts';

test('phone numbers become full international digits', () => {
  const cases: [string, string][] = [
    ['0599123456', '970599123456'],
    ['599123456', '970599123456'],
    ['+970 599 123 456', '970599123456'],
    ['00970599123456', '970599123456'],
    ['970599123456', '970599123456'],
    ['+970 (0)59-912-3456', '970599123456'],
    ['٠٥٩٩١٢٣٤٥٦', '970599123456'],
    ['\u202A+972 50-123-4567\u202C', '972501234567'],
    ['972501234567', '972501234567'],
    ['962791234567', '962791234567'],
    ['https://wa.me/970599123456?text=hi', '970599123456'],
    ['+39 06 1234 5678', '390612345678'],
  ];
  for (const [input, expected] of cases) assert.deepEqual(normalizePhone(input, '970'), { number: expected, ok: true }, input);
  assert.equal(normalizePhone('0501234567', '972').number, '972501234567');
  assert.equal(normalizePhone('', '970').ok, false);
  assert.equal(normalizePhone('123', '970').ok, false);
  assert.equal(swapPalestinianCode('970599123456'), '972599123456');
  assert.equal(swapPalestinianCode('962791234567'), null);
});

test('instagram names are cleaned', () => {
  const cases: [string, string][] = [
    ['@Luna.Wear', 'luna.wear'],
    ['luna_wear', 'luna_wear'],
    ['https://www.instagram.com/luna.wear/?igsh=abc123', 'luna.wear'],
    ['instagram.com/luna.wear', 'luna.wear'],
    ['https://instagram.com/luna.wear/reel/Cxyz/', 'luna.wear'],
    ['https://ig.me/m/luna.wear', 'luna.wear'],
    ['\u200F@luna.wear ', 'luna.wear'],
    ['https://www.instagram.com/reel/Cxyz/', ''],
    ['لونا', ''],
    ['two words', ''],
    ['', ''],
  ];
  for (const [input, expected] of cases) assert.equal(cleanInstagram(input), expected, input);
});

test('amounts accept Arabic digits', () => {
  assert.equal(parseAmount('١٬٢٥٠٫٥'), 1250.5);
  assert.equal(parseAmount('1,500 ₪'), 1500);
  assert.equal(parseAmount(''), null);
});

test('templates keep emojis and line breaks', () => {
  assert.equal(fillTemplate('مرحبا {brand} 👋\nعن {product}', { brand: 'لونا $& 🌙' }), 'مرحبا لونا $& 🌙 👋\nعن منتجكم');
  assert.equal(countChars('👋🏽'), 2);
  assert.equal(countChars('سلام'), 4);
  assert.equal(searchKey('أَزْياء  فَتاة'), searchKey('ازياء فتاه'));
  const request = buildAiRequest({
    brand: 'لونا', product: 'فستان', title: 'إعلان الصيف', channel: 'instagram', notes: 'بيحبوا الهدوء', kind: 'first',
  });
  for (const part of ['لونا', 'فستان', 'إعلان الصيف', 'انستغرام', 'بيحبوا الهدوء']) assert.ok(request.includes(part));
});

test('dates', () => {
  const now = new Date(2027, 0, 10, 20, 15).getTime();
  assert.equal(relativeDay(addDays(now, 1), now), 'بكرا');
  assert.equal(relativeDay(addDays(now, -1), now), 'مبارح');
  assert.equal(relativeDay(addDays(now, -3), now), 'قبل 3 أيام');
  assert.equal(countDays(2), 'يومين');
  assert.equal(countDays(14), '14 يوم');
  assert.equal(new Date(defaultTimeOn(now, now)).getHours(), 21);
  assert.equal(new Date(defaultTimeOn(addDays(now, 1), now)).getHours(), 18);
  assert.equal(fromInputs('2027-01-12', '09:30'), new Date(2027, 0, 12, 9, 30).getTime());
  assert.equal(fromInputs('', ''), null);
});

const settings = { followUpEnabled: true, followUpDays: 3 } as Settings;
const send = (patch: Partial<SendRecord> = {}): SendRecord => ({
  id: 's', clientId: 'c', adId: 'a', channel: 'whatsapp', message: '', followUpMessage: '', plannedAt: null, status: 'ready', sentAt: null,
  repliedAt: null, liked: null, askedPrice: null, step: 'idle', stepAt: null, stepMode: 'first', followUpAt: null,
  followUpManual: false, followUpOff: false, followUpCount: 0, lastTouchAt: null, history: [], createdAt: 0,
  updatedAt: 0, archived: false, deletedAt: null, ...patch,
});

test('sending creates a follow-up, an answer removes it', () => {
  const now = new Date(2027, 0, 10, 12).getTime();
  const sent = { ...send({ step: 'shared' }), ...confirmSent(send({ step: 'shared' }), settings, now) };
  assert.equal(sent.status, 'sent');
  assert.equal(sent.sentAt, now);
  assert.equal(sent.followUpAt, addDays(now, 3));
  assert.equal(sent.step, 'idle');

  const replied = { ...sent, ...changeStatus(sent, 'replied', settings, now + 1) };
  assert.equal(replied.followUpAt, null);
  assert.equal(replied.repliedAt, now + 1);
  assert.equal(replied.history.length, 2);

  const follow = { ...sent, stepMode: 'followup' as const };
  const again = { ...follow, ...confirmSent(follow, settings, addDays(now, 3)) };
  assert.equal(again.followUpCount, 1);
  assert.equal(again.sentAt, now, 'the first send date stays');
  assert.equal(again.followUpAt, addDays(now, 6));
});

test('reactions move the status forward only', () => {
  const sent = send({ status: 'sent', sentAt: 1, lastTouchAt: 1, followUpAt: 5 });
  assert.equal(react(sent, { liked: true }, settings, 9).status, 'interested');
  assert.equal(react(sent, { liked: false }, settings, 9).status, 'replied');
  assert.equal(react(sent, { askedPrice: true }, settings, 9).status, 'interested');
  assert.equal(react(sent, { askedPrice: false }, settings, 9).status, undefined);
  assert.equal(react(send({ status: 'agreed' }), { liked: true }, settings, 9).status, undefined);
  assert.equal(react(sent, { liked: true }, settings, 9).history?.length, 2);
});

test('today lists', () => {
  const now = new Date(2027, 0, 10, 12).getTime();
  const all = [
    send({ id: 'late', status: 'scheduled', plannedAt: addDays(now, -1) }),
    send({ id: 'today', status: 'scheduled', plannedAt: now - 3_600_000 }),
    send({ id: 'later', status: 'scheduled', plannedAt: addDays(now, 1) }),
    send({ id: 'due', status: 'sent', followUpAt: now }),
    send({ id: 'muted', status: 'sent', followUpAt: now, followUpOff: true }),
    send({ id: 'ready' }),
    send({ id: 'open', step: 'opened', stepAt: now }),
  ];
  const ids = (rows: SendRecord[]) => rows.map((r) => r.id);
  const lists = buildToday(all, settings, startOfDay(now), endOfDay(now));
  assert.deepEqual(ids(lists.late), ['late']);
  assert.deepEqual(ids(lists.today), ['today']);
  assert.deepEqual(ids(lists.followUps), ['due']);
  assert.deepEqual(ids(lists.ready), ['ready']);
  assert.deepEqual(ids(lists.unanswered), ['open']);
  const off = buildToday(all, { ...settings, followUpEnabled: false }, startOfDay(now), endOfDay(now));
  assert.deepEqual(off.followUps, []);
});

test('planning and changing the default days', () => {
  assert.equal(planFor(send(), 100, 1, 'x').status, 'scheduled');
  assert.equal(planFor(send({ status: 'scheduled' }), null, 1, '').status, 'ready');
  assert.equal(planFor(send({ status: 'sent' }), 100, 1, 'x').status, undefined);
  const now = Date.now();
  assert.equal(recalcFollowUp(send({ status: 'sent', lastTouchAt: now }), { followUpDays: 7 }), addDays(now, 7));
  assert.equal(recalcFollowUp(send({ status: 'sent', lastTouchAt: now, followUpManual: true, followUpAt: 5 }), { followUpDays: 7 }), 5);
});

test('calendar file has an alert and short lines', () => {
  const ics = buildIcs({ id: '1', title: 'ابعت إعلان لونا, هلا; الآن', details: 'سطر أول\nسطر ثاني '.repeat(8), start: Date.UTC(2027, 0, 12, 16) }, 0);
  assert.ok(ics.includes('DTSTART:20270112T160000Z'));
  assert.ok(ics.includes('BEGIN:VALARM'));
  assert.ok(ics.includes('\\, هلا\\;'));
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test('zip files survive a round trip and detect damage', async () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const big = crypto.getRandomValues(new Uint8Array(60_000));
  const zip = await writeZip([
    { path: 'data.json', data: new Blob(['{"نص":"👋"}']) },
    { path: 'video/عربي.mp4', data: new Blob([big]) },
  ]);
  const entries = await readZip(zip);
  assert.deepEqual(entries.map((e) => e.path), ['data.json', 'video/عربي.mp4']);
  assert.equal(new TextDecoder().decode(await readEntry(zip, entries[0])), '{"نص":"👋"}');
  assert.deepEqual(new Uint8Array(await readEntry(zip, entries[1])), big);

  const damaged = new Uint8Array(await zip.arrayBuffer());
  damaged[entries[1].offset + 200] ^= 0xff;
  await assert.rejects(readEntry(new Blob([damaged]), entries[1]), /broken-zip/);
  await assert.rejects(readZip(new Blob(['hello world, this is not a zip file'])), /not-a-zip/);
});
