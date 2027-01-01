import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { open } from '../context.mjs';

// Offline use, backup and restore.
const t = await open({ seed: true });
const { b, CLIPS, URL, rows, alive, patch, go, reload, restart, shot, stub, step, day, finish, server } = t;
const { luna, dress, zahraSend, dressSend } = t.seeded;

await step('works offline after a full restart', async () => {
  server.stop();
  await sleep(500);
  await assert.rejects(fetch(URL));
  await restart();
  await b.see('اليوم');
  await stub();
  await go('ads');
  await b.see('لونا');
  assert.ok(await b.run(`await document.fonts.ready; return document.fonts.check('16px "Readex Pro Variable"', 'سلام')`), 'font is local');
  await go('new');
  await b.fill('اسم البراند', 'أوفلاين');
  await b.fill('انستغرام', 'offline.brand');
  await b.tap('احفظ');
  await sleep(300);
  assert.ok((await rows('clients')).some((c) => c.brand === 'أوفلاين'));
  await server.start();
});

await step('an update asks first and keeps every record', async () => {
  const before = [await rows('clients'), await rows('ads'), await rows('sends'), await rows('media')];
  server.newVersion = true;
  await reload();
  await b.see('في تحديث جديد للتطبيق', 10_000);
  await shot('49-update');
  await b.js('window.__old = true');
  await b.tap('حدّث');
  await b.until(async () => !(await b.js('return Boolean(window.__old)')) && (await b.find('#root > *')), 'new version opened', 10_000);
  assert.deepEqual(await b.run('return (await caches.keys()).filter((key) => key.startsWith("al-omala-"))'), ['al-omala-next']);
  assert.deepEqual([await rows('clients'), await rows('ads'), await rows('sends'), await rows('media')], before);
  await b.see('اليوم');
});

let snapshot;
const TABLES = ['clients', 'ads', 'sends', 'deals', 'templates', 'settings', 'media'];
const readAll = async () => Object.fromEntries(await Promise.all(TABLES.map(async (table) => [table, (await rows(table)).sort((x, y) => (x.id < y.id ? -1 : 1))])));

await step('backup: data first, then videos', async () => {
  await b.go(`${URL}/`);
  await b.until(() => b.find('#root > *'), 'app start');
  await stub();
  await go('backup');
  await shot('37-backup');
  await b.tap('جهّز النسخة');
  await b.until(() => b.find('.btn-main:not(:disabled)', 'احفظ الملف'), 'part 1');
  await shot('38-backup-parts');
  for (let i = 0; i < 20 && !(await b.text()).includes('النسخة كاملة'); i++) {
    const button = await b.find('.btn-main:not(:disabled)', 'احفظ الملف');
    if (button) await b.js('arguments[0].click()', button);
    await sleep(400);
  }
  await b.see('النسخة كاملة');
  const names = await b.js('return window.__shared.map((s) => s.files[0].name)');
  assert.ok(names.length >= 2 && names.every((n) => n.endsWith('.zip')), names.join());
  snapshot = await readAll();
  assert.ok(snapshot.settings[0].lastBackupAt > 0);
});

await step('restore on an empty phone brings everything back, video bytes included', async () => {
  const files = await b.run(`
    const out = [];
    for (const s of window.__shared) {
      const bytes = new Uint8Array(await s.files[0].arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      out.push({ name: s.files[0].name, type: 'application/zip', data: btoa(text) });
    }
    return out;`);
  const hash = `
    const open = indexedDB.open('al-omala');
    const db = await new Promise((r) => { open.onsuccess = () => r(open.result); });
    const all = await new Promise((r) => { const q = db.transaction('files').objectStore('files').getAll(); q.onsuccess = () => r(q.result); });
    db.close();
    const out = {};
    for (const m of all) out[m.id] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob([m.data]).arrayBuffer()))].join();
    return out;`;
  const before = await b.run(hash);
  await go('today');
  await b.run(`await Promise.race([new Promise((r, j) => { const q = indexedDB.deleteDatabase('al-omala'); q.onsuccess = r; q.onerror = j; }), new Promise((r) => setTimeout(r, 4000))]); localStorage.clear();`);
  await b.go(`${URL}/`);
  await b.see('ابدأ بأول إعلان مجاني');
  await stub();
  await go('backup');
  await b.giveFiles('اختار ملفات النسخة', [{ name: 'x.zip', type: 'application/zip', data: Buffer.from('not a backup at all, sorry').toString('base64') }]);
  await b.see('مش نسخة احتياطية');
  assert.equal((await rows('clients')).length, 0);
  await b.giveFiles('اختار ملفات النسخة', files);
  await b.see('رجعت البيانات', 20_000);
  await b.js('window.scrollTo(0, 9999)');
  await shot('39-restored');
  const after = await readAll();
  for (const table of TABLES) {
    const strip = (list) => list.map(({ lastBackupAt: _a, ...rest }) => rest);
    assert.deepEqual(strip(after[table]), strip(snapshot[table]), table);
  }
  assert.deepEqual(await b.run(hash), before);
  // Running it again must not duplicate anything.
  await b.giveFiles('اختار ملفات النسخة', files);
  await sleep(1500);
  assert.equal((await rows('ads')).length, snapshot.ads.length);
});

await finish();
