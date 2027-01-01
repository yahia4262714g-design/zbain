import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { open } from '../context.mjs';

// Finding, playing, editing, copying and deleting.
const t = await open({ seed: true });
const { b, CLIPS, URL, rows, alive, patch, go, reload, restart, shot, stub, step, day, finish, server } = t;
const { luna, dress, zahraSend, dressSend } = t.seeded;

await step('search and filters', async () => {
  await go('ads');
  await shot('26-ads');
  await b.fill('دوّر على براند أو منتج', 'عِطر');
  await sleep(200);
  assert.equal(await b.js(`return document.querySelectorAll('main ul.grid > li').length`), 1);
  await b.fill('دوّر على براند أو منتج', 'مش موجود');
  await b.see('ما لقينا إشي');
  await shot('27-search-empty');
  await b.tap('اعرض الكل');
  await b.tap('اتفقنا', '.chip');
  assert.equal(await b.js(`return document.querySelectorAll('main ul.grid > li').length`), 1);
  await go('clients');
  await shot('28-clients');
  assert.ok((await b.js(`return [...document.querySelectorAll('main ul.card > li')].find((li) => li.innerText.includes('لونا')).innerText`)).includes('اتفقنا'), 'a newer ready ad does not hide the agreement');
  await b.fill('دوّر على عميل', 'zahra');
  await sleep(200);
  assert.equal(await b.js(`return document.querySelectorAll('main ul.card > li').length`), 1);
});

await step('full screen player', async () => {
  await go('ads?f=agreed');
  await b.tap('شغّل فيديو لونا');
  await b.until(() => b.js(`const v = document.querySelector('[role=dialog] video'); return v && v.readyState >= 2 && v.videoWidth`), 'video plays', 10_000);
  await shot('29-player');
  await b.tap('إغلاق');
});

await step('edit an ad: title, cost, notes, product picture', async () => {
  await go(`edit/${dress.id}`);
  await b.fill('عنوان الإعلان', 'لونا - صيف 2027');
  await b.fill('كلّفك', '35.5');
  await b.fill('ملاحظات', 'بدهم ألوان هادية 🌿\nوبدون موسيقى عالية');
  await b.files('ضيف صور للمنتج', ['public/icons/icon-192.png']);
  await shot('30-ad-edit');
  await b.tap('احفظ التعديل');
  const ad = (await rows('ads')).find((a) => a.id === dress.id);
  assert.equal(ad.title, 'لونا - صيف 2027');
  assert.equal(ad.cost, 35.5);
  assert.equal(ad.notes, 'بدهم ألوان هادية 🌿\nوبدون موسيقى عالية');
  assert.equal(ad.imageIds.length, 1);
  assert.equal(ad.videoId, dress.videoId);
});

await step('edit a client: notes and number', async () => {
  await go(`client/${luna.id}`);
  await b.tap('تعديل');
  await shot('31-client-edit');
  await b.tap('بدّله لـ');
  await b.see('+972 59 912 3456');
  await b.fill('ملاحظات', 'المسؤولة بترد المسا');
  await b.tap('احفظ', '[role=dialog] button');
  const client = (await rows('clients')).find((c) => c.id === luna.id);
  assert.equal(client.whatsapp, '972599123456');
  assert.equal(client.notes, 'المسؤولة بترد المسا');
});

await step('duplicate, archive, delete with undo, delete for good', async () => {
  const before = (await alive('ads')).length;
  await go(`ad/${dress.id}`);
  await b.tap('خيارات');
  await shot('32-menu');
  const [toast, sheet] = await b.js(`return ['.toast', '.sheet'].map((c) => { const r = document.querySelector(c)?.getBoundingClientRect(); return r && [r.top, r.bottom]; })`);
  if (toast) assert.ok(toast[1] - toast[0] < 80 && toast[1] < sheet[0], `message covers the sheet: ${toast} / ${sheet}`);
  await b.tap('انسخ الإعلان');
  assert.equal((await alive('ads')).length, before + 1);
  await b.tap('خيارات');
  await b.tap('أرشفة');
  assert.equal((await alive('ads')).filter((a) => a.archived).length, 1);
  await b.tap('خيارات');
  await b.tap('حذف');
  await b.see('تحذف هالإعلان؟');
  await shot('33-confirm-delete');
  await b.tap('احذف');
  assert.equal((await alive('ads')).length, before);
  await shot('34-undo-toast');
  await b.tap('تراجع');
  assert.equal((await alive('ads')).length, before + 1);
  const copy = (await alive('ads')).find((a) => a.archived);
  await go(`ad/${copy.id}`);
  await b.tap('خيارات');
  await b.tap('حذف');
  await b.tap('احذف');
  await sleep(7600);
  assert.ok(!(await rows('ads')).some((a) => a.id === copy.id), 'really removed after the undo window');
  assert.ok((await rows('media')).some((m) => m.id === dress.videoId), 'files shared with the original stay');
});

await step('deleting a client hides everything of theirs, undo returns it', async () => {
  const before = [(await alive('ads')).length, (await alive('sends')).length, (await alive('deals')).length];
  await go(`client/${luna.id}`);
  await b.tap('خيارات');
  await b.tap('حذف');
  await b.tap('احذف');
  assert.equal((await alive('deals')).length, 0);
  await b.tap('تراجع');
  assert.deepEqual([(await alive('ads')).length, (await alive('sends')).length, (await alive('deals')).length], before);
});

await step('remove only the video, keep the cover', async () => {
  const extra = (await rows('ads')).find((a) => a.clientId === luna.id && a.videoId && a.id !== dress.id);
  if (!extra) return;
  await go(`ad/${extra.id}`);
  await b.tap('خيارات');
  await b.tap('شيل الفيديو من التطبيق');
  await b.tap('إغلاق', '.toast button').catch(() => undefined);
  await sleep(7200);
  assert.ok(!(await rows('media')).some((m) => m.id === extra.videoId));
});

await step('full storage is explained and nothing half-saved stays', async () => {
  const before = [(await rows('ads')).length, (await rows('media')).length, (await rows('clients')).length];
  await go('new');
  await b.files('اختار الفيديو', [`${CLIPS}/c.mp4`]);
  await b.until(() => b.find('main img'), 'cover', 15_000);
  await b.js(`window.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, ...r) { if (v && v.data && v.data.type === 'video/mp4') throw new DOMException('full', 'QuotaExceededError'); return window.__put.call(this, v, ...r); };`);
  const cover = await b.js(`return document.querySelector('[role=switch]').getAttribute('aria-checked')`);
  if (cover === 'true') await b.tap('خزّن الغلاف بس', '[role=switch]');
  await b.fill('اسم البراند', 'تجربة');
  await b.fill('انستغرام', 'test.brand');
  await b.tap('احفظ');
  await b.see('المساحة مليانة');
  await shot('35-storage-full');
  await b.js('IDBObjectStore.prototype.put = window.__put');
  await b.tap('فهمت');
  assert.deepEqual([(await rows('ads')).length, (await rows('media')).length, (await rows('clients')).length], before);
});

await finish();
