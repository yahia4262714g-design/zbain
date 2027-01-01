import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { open } from '../context.mjs';

// A new phone: first ad, sending through WhatsApp and Instagram, answers and money.
const t = await open({ seed: false });
const { b, CLIPS, URL, rows, alive, patch, go, reload, restart, shot, stub, step, day, finish, server } = t;
const MESSAGE = 'مرحبا لونا 👋🏽✨\n\nعملتلكم إعلان هدية 🎬\nشو رأيكم؟';

await b.see('ابدأ بأول إعلان مجاني');
await shot('01-welcome');

await step('required fields are explained', async () => {
  await b.tap('ضيف أول إعلان');
  await b.tap('احفظ');
  await b.see('اكتب اسم البراند.');
  await b.see('حط يوزر الانستغرام.');
  await shot('02-add-errors');
});

await step('add an ad: video, cover, Instagram link and Arabic phone digits are cleaned', async () => {
  await b.files('اختار الفيديو', [`${CLIPS}/a.mp4`]);
  await b.until(() => b.find('main img'), 'cover from video', 15_000);
  await b.fill('اسم البراند', 'لونا');
  await b.fill('انستغرام', 'https://www.instagram.com/Luna.Wear/?igsh=abc');
  await b.see('@luna.wear');
  await b.fill('واتساب', '٠٥٩ ٩١٢ ٣٤٥٦');
  await b.see('+970 59 912 3456');
  await b.fill('المنتج', 'فستان صيفي');
  await b.fill('المسج', MESSAGE);
  await b.tap('اليوم', '.chip');
  await shot('03-add-filled');
  await b.js('window.scrollTo(0, 9999)');
  await shot('04-add-bottom');
  await b.tap('احفظ');
  await b.see('ابعته هلا');
  const [client] = await rows('clients');
  assert.equal(client.instagram, 'luna.wear');
  assert.equal(client.whatsapp, '970599123456');
  const [send] = await rows('sends');
  assert.equal(send.message, MESSAGE);
  assert.equal(send.status, 'scheduled');
  assert.equal(new Date(send.plannedAt).toDateString(), day(0));
  const media = await rows('media');
  assert.deepEqual(media.map((m) => m.kind).sort(), ['cover', 'video']);
  await shot('05-today');
});

await step('data survives a reload', async () => {
  await reload();
  await b.see('لونا');
  assert.equal((await rows('sends'))[0].message, MESSAGE);
});

await step('same Instagram account adds to the same client; cover only keeps the video out', async () => {
  await go('new');
  await b.files('اختار الفيديو', [`${CLIPS}/b.mp4`]);
  await b.until(() => b.find('main img'), 'cover', 15_000);
  await b.tap('خزّن الغلاف بس', '[role=switch]');
  await b.fill('اسم البراند', 'لونا وير');
  await b.fill('انستغرام', '@luna.wear');
  await b.see('رح ينضاف الإعلان إله');
  await b.fill('المنتج', 'جاكيت');
  await b.tap('احفظ');
  await b.see('جاهزين بدون موعد');
  assert.equal((await rows('clients')).length, 1);
  const ads = await rows('ads');
  assert.equal(ads.length, 2);
  const jacket = ads.find((a) => a.product === 'جاكيت');
  assert.equal(jacket.videoId, null);
  assert.ok(jacket.coverId);
});

await step('several videos become drafts, a known brand is linked', async () => {
  await go('new');
  await b.files('اختار الفيديو', [`${CLIPS}/a.mp4`, `${CLIPS}/b.mp4`, `${CLIPS}/c.mp4`]);
  await b.until(async () => !(await b.js(`return [...document.querySelectorAll('.dock button')][0].disabled`)), 'covers ready', 30_000);
  await b.fill('اسم البراند للفيديو 1', 'لونا');
  await b.fill('اسم البراند للفيديو 2', 'زهرة');
  await shot('06-many-drafts');
  await b.tap('احفظ الكل');
  await b.see('الإعلانات');
  const ads = await rows('ads');
  assert.equal(ads.length, 5);
  assert.equal(ads.filter((a) => a.clientId === null).length, 2);
  assert.equal(ads.filter((a) => a.title === 'زهرة').length, 1);
});

await step('finish a draft', async () => {
  await b.tap('مسودات');
  await b.tap('زهرة');
  await b.tap('كمّل البيانات');
  await b.fill('انستغرام', 'zahra_perfumes');
  await b.fill('المنتج', 'عطر');
  await b.tap('احفظ');
  await sleep(300);
  const zahra = (await rows('clients')).find((c) => c.brand === 'زهرة');
  assert.equal(zahra.whatsapp, '');
  const send = (await rows('sends')).find((s) => s.clientId === zahra.id);
  assert.equal(send.channel, 'instagram');
});

const luna = (await rows('clients')).find((c) => c.brand === 'لونا');
const dress = (await rows('ads')).find((a) => a.product === 'فستان صيفي');
const dressSend = (await rows('sends')).find((s) => s.adId === dress?.id);
const getDress = async () => (await rows('sends')).find((s) => s.id === dressSend.id);

await step('WhatsApp tap 1: copies the message and opens the right chat', async () => {
  await go(`send/${dressSend.id}`);
  await shot('07-send-ready');
  await b.tap('انسخ المسج وافتح المحادثة');
  assert.deepEqual(await b.js('return window.__links'), ['https://wa.me/970599123456']);
  assert.deepEqual(await b.js('return window.__copied'), [MESSAGE]);
  assert.equal((await getDress()).step, 'opened');
});

await step('progress between tap 1 and tap 2 survives closing the app', async () => {
  await restart();
  await b.see('انبعت لـلونا؟');
  await shot('08-today-unanswered');
  await b.tap('كمّل');
  await b.see('ابعت الفيديو');
  await shot('09-send-video');
});

await step('a cancelled share is not an error', async () => {
  await b.js(`window.__shareMode = 'cancel'`);
  await b.tap('ابعت الفيديو');
  assert.equal((await getDress()).step, 'opened');
  assert.ok(!(await b.text()).includes('ما فتحت المشاركة'));
});

await step('a blocked share offers another way', async () => {
  await b.js(`window.__shareMode = 'blocked'`);
  await b.tap('ابعت الفيديو');
  await b.see('ما فتحت المشاركة');
  await b.tap('إغلاق', '[role=dialog] button');
});

await step('tap 2 shares only the video file', async () => {
  await b.js(`window.__shareMode = 'ok'; window.__shared = []`);
  await b.tap('ابعت الفيديو');
  const shared = await b.js('return window.__shared.map((s) => ({ keys: s.keys, n: s.files.length, type: s.files[0].type, size: s.files[0].size, name: s.files[0].name }))');
  assert.equal(shared.length, 1);
  assert.deepEqual(shared[0].keys, ['files']);
  assert.equal(shared[0].type, 'video/mp4');
  assert.equal(shared[0].name, 'luna.wear.mp4');
  assert.ok(shared[0].size > 1000);
  await b.see('انبعت؟');
  await shot('10-ask-sent');
});

await step('"yes" saves the date, the status and a follow-up after 3 days', async () => {
  await b.tap('آه');
  await b.see('تمام، انسجّل');
  await shot('11-done');
  const send = await getDress();
  assert.equal(send.status, 'sent');
  assert.equal(new Date(send.sentAt).toDateString(), day(0));
  assert.equal(new Date(send.followUpAt).toDateString(), day(3));
  assert.equal(send.step, 'idle');
  assert.equal(send.history.find((h) => h.type === 'sent').detail, MESSAGE);
});

await step('calendar file is offered', async () => {
  await b.js('window.__shared = []');
  await b.tap('أضف للتقويم');
  await shot('12-calendar');
  await b.tap('تقويم الآيفون');
  const ics = await b.run('return window.__shared[0].files[0].text()');
  assert.ok(ics.includes('BEGIN:VALARM'));
});

await step('ad without a stored video asks right after opening the chat; "not yet" goes back', async () => {
  const jacket = (await rows('ads')).find((a) => a.product === 'جاكيت');
  const send = (await rows('sends')).find((s) => s.adId === jacket.id);
  await go(`send/${send.id}`);
  await b.tap('قوالب');
  await shot('13-templates-sheet');
  await b.tap('أول مسج');
  await b.js('window.__copied = []; window.__links = []');
  await b.tap('انسخ المسج وافتح المحادثة');
  const [copied] = await b.js('return window.__copied');
  assert.ok(copied.startsWith('مرحبا لونا 👋\n') && copied.includes('جاكيت') && !copied.includes('{'));
  await b.see('انبعت؟');
  await shot('14-ask-photos');
  await b.tap('لسا');
  await b.see('انسخ المسج وافتح المحادثة');
  assert.equal((await rows('sends')).find((s) => s.id === send.id).status, 'ready');
});

await step('Instagram: copies, opens ig.me, keeps the profile link visible', async () => {
  const zahra = (await rows('clients')).find((c) => c.brand === 'زهرة');
  const send = (await rows('sends')).find((s) => s.clientId === zahra.id);
  await go(`send/${send.id}`);
  await b.fill('المسج', 'هلا زهرة 🌸');
  await b.js('window.__links = []; window.__copied = []');
  await shot('15-send-instagram');
  await b.tap('انسخ المسج وافتح المحادثة');
  await b.tap('ما فتحت المحادثة؟ افتح صفحته');
  assert.deepEqual(await b.js('return window.__links'), ['https://ig.me/m/zahra_perfumes', 'https://www.instagram.com/zahra_perfumes/']);
  assert.equal((await b.js('return window.__copied'))[0], 'هلا زهرة 🌸');
  await b.see('المسج منسوخ، الصقه');
  await b.tap('آه');
  await b.see('تمام، انسجّل');
});

await step('AI request holds the brand, product, channel and notes', async () => {
  await go(`send/${dressSend.id}`);
  await b.js('window.__copied = []');
  await b.tap('جهّز طلب للـAI');
  const [request] = await b.js('return window.__copied');
  for (const part of ['لونا', 'فستان صيفي', 'واتساب']) assert.ok(request.includes(part));
});

await step('one-tap answers move the status, undo brings it back', async () => {
  await go(`ad/${dress.id}`);
  await shot('16-ad');
  await b.js('window.scrollTo(0, 560)');
  await shot('17-ad-answers');
  await b.tap('آه', '[aria-label="سأل عن السعر؟"] button');
  let send = await getDress();
  assert.equal(send.status, 'interested');
  assert.equal(send.askedPrice, true);
  assert.equal(send.followUpAt, null);
  await b.tap('رفض', '[aria-label="الحالة"] button');
  assert.equal((await getDress()).status, 'rejected');
  await b.tap('تراجع');
  assert.equal((await getDress()).status, 'interested');
});

await step('money: price, agreement, payments', async () => {
  await b.tap('اتفقنا', '[aria-label="الحالة"] button');
  await b.see('سعر جديد');
  await b.fill('شو الشغل؟', '4 فيديوهات بالشهر');
  await b.fill('السعر اللي حكيته', '١٢٠٠');
  await b.fill('اتفقنا على', '1000');
  await shot('18-deal-sheet');
  await b.tap('احفظ', '[role=dialog] button');
  await go(`client/${luna.id}`);
  await b.tap('دفعة');
  await b.fill('دفعة جديدة', '400');
  await b.tap('سجّل الدفعة');
  await b.see('باقي');
  const [deal] = await rows('deals');
  assert.equal(deal.price, 1200);
  assert.equal(deal.agreed, 1000);
  assert.equal(deal.payments[0].amount, 400);
  await b.js('window.scrollTo(0, 0)');
  await sleep(3000);
  await shot('19-client');
  await b.js('window.scrollTo(0, 9999)');
  await shot('20-client-bottom');
});

await finish();
