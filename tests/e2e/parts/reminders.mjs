import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { open } from '../context.mjs';

// Follow-ups, dates, templates, both themes and layout width.
const t = await open({ seed: true });
const { b, CLIPS, URL, rows, alive, patch, go, reload, restart, shot, stub, step, day, finish, server } = t;
const { luna, dress, zahraSend, dressSend } = t.seeded;

await step('a due follow-up shows in Today and can be switched off and on', async () => {
  await patch('sends', zahraSend.id, { followUpAt: Date.now() - 3_600_000, lastTouchAt: Date.now() - 3 * 86_400_000 });
  await go('today');
  await reload();
  await b.see('لازم تتابع معهم');
  await shot('21-today-followup');
  await go('settings');
  await shot('22-settings');
  await b.js('window.scrollTo(0, 9999)');
  await shot('23-settings-bottom');
  await b.tap('ذكّرني أتابع', '[role=switch]');
  await go('today');
  assert.ok(!(await b.text()).includes('لازم تتابع معهم'));
  await go('settings');
  await b.tap('ذكّرني أتابع', '[role=switch]');
  await go('today');
  await b.see('لازم تتابع معهم');
});

await step('send a follow-up: counted, and the next one is 3 days later', async () => {
  await b.tap('زهرة', 'main li button');
  await b.js('window.__copied = []');
  await shot('24-followup');
  await b.tap('انسخ المسج وافتح المحادثة');
  assert.ok((await b.js('return window.__copied'))[0].startsWith('مرحبا زهرة'));
  await b.tap('آه');
  await b.see('تمام، انسجّل');
  const send = (await rows('sends')).find((s) => s.id === zahraSend.id);
  assert.equal(send.followUpCount, 1);
  assert.equal(send.message, 'هلا زهرة 🌸');
  assert.equal(new Date(send.followUpAt).toDateString(), day(3));
});

await step('changing the default days moves open follow-ups', async () => {
  await go('settings');
  await b.tap('أكتر');
  const send = (await rows('sends')).find((s) => s.id === zahraSend.id);
  assert.equal(new Date(send.followUpAt).toDateString(), day(4));
  await b.tap('أقل');
});

await step('snooze and planned date', async () => {
  await go(`ad/${zahraSend.adId}`);
  await b.tap('أسبوع');
  const send = (await rows('sends')).find((s) => s.id === zahraSend.id);
  assert.equal(new Date(send.followUpAt).toDateString(), day(10));
  const jacket = (await rows('ads')).find((a) => a.product === 'جاكيت');
  await go(`ad/${jacket.id}`);
  await b.tap('حدّد موعد');
  await b.tap('بكرا', '[role=dialog] .chip');
  await shot('25-plan-sheet');
  await b.tap('احفظ الموعد');
  const planned = (await rows('sends')).find((s) => s.adId === jacket.id);
  assert.equal(planned.status, 'scheduled');
  assert.equal(new Date(planned.plannedAt).toDateString(), day(1));
});

await step('templates: add and use {brand}', async () => {
  await go('templates');
  await shot('36-templates');
  await b.tap('قالب جديد');
  await b.fill('اسم القالب', 'رمضان');
  await b.fill('المسج', 'كل عام وإنتو بخير {brand} 🌙\n{product} جاهز');
  await b.tap('احفظ', '[role=dialog] button');
  await b.see('رمضان');
});

await step('dark theme', async () => {
  await go('settings');
  await b.tap('داكن');
  assert.equal(await b.js('return document.documentElement.dataset.theme'), 'dark');
  await shot('40-dark-settings');
  for (const [name, path] of [
    ['41-dark-today', 'today'], ['42-dark-ads', 'ads'], ['43-dark-clients', 'clients'], ['44-dark-client', `client/${luna.id}`],
    ['45-dark-ad', `ad/${dress.id}`], ['46-dark-send', `send/${zahraSend.id}`], ['47-dark-new', 'new'], ['48-dark-backup', 'backup'],
  ]) {
    await go(path);
    await shot(name);
  }
  await reload();
  assert.equal(await b.js('return document.documentElement.dataset.theme'), 'dark', 'theme stays after reload');
  await go('settings');
  await b.tap('فاتح');
});

await step('no horizontal scrolling on any screen, also on the smallest iPhone', async () => {
  await b.viewport(375, 667);
  for (const path of ['today', 'ads', 'clients', 'settings', 'templates', 'backup', 'new', `client/${luna.id}`, `ad/${dress.id}`, `edit/${dress.id}`, `send/${dressSend.id}`]) {
    await go(path);
    const wide = await b.js(`return document.documentElement.scrollWidth - innerWidth`);
    assert.ok(wide <= 0, `${path} is ${wide}px too wide`);
    await shot(`se-${path.split('/')[0]}`);
  }
});

await finish();
