import assert from 'node:assert/strict';
import { open } from '../context.mjs';

// WebKit refuses to store files in private tabs, and some iOS versions do the same in normal ones.
// The app must then store plain bytes instead of losing the video.
const t = await open({ seed: false, isPrivate: true });
const { b, CLIPS, rows, go, reload, step, finish } = t;

await step('a refused file is stored as bytes, then plays and is ready to share', async () => {
  await go('new');
  await b.files('اختار الفيديو', [`${CLIPS}/a.mp4`]);
  await b.until(() => b.find('main img'), 'cover', 15_000);
  await b.fill('اسم البراند', 'لونا');
  await b.fill('انستغرام', 'luna.wear');
  await b.fill('المسج', 'مرحبا');
  await b.tap('احفظ');
  await b.see('جاهزين بدون موعد');
  assert.equal((await rows('media')).length, 2);
  await reload();
  await go('ads');
  await b.tap('شغّل فيديو لونا');
  await b.until(() => b.js(`const v = document.querySelector('[role=dialog] video'); return v && v.readyState >= 2 && v.videoWidth`), 'video plays', 10_000);
  await b.tap('إغلاق');
  const [send] = await rows('sends');
  await go(`send/${send.id}`);
  await b.tap('انسخ المسج وافتح المحادثة');
  await b.tap('ابعت الفيديو');
  assert.ok((await b.js('return window.__shared[0].files[0].size')) > 1000);
});

await finish();
