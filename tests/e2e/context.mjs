// Everything a part needs: its own server, its own browser, helpers and (optionally) sample data.
// Parts share nothing, so they can run at the same time.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Browser, startDriver } from './driver.mjs';

const CLIPS = process.env.CLIPS;
const OUT = process.env.OUT;
const SLOT = Number(process.env.SLOT ?? 0);
const PORT = 4200 + SLOT;
const URL = `http://localhost:${PORT}`;

// The test browser has no share sheet and must not really open WhatsApp, so both are recorded instead.
const STUBS = `
  window.__copied = []; window.__links = []; window.__shared = []; window.__shareMode = 'ok';
  document.execCommand = (name) => { if (name !== 'copy') return false; window.__copied.push(document.activeElement.value); return true; };
  window.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a && a.origin !== location.origin && !a.href.startsWith('blob:')) { e.preventDefault(); window.__links.push(a.href); }
  });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => window.__shareMode !== 'none' && d.files.length > 0 });
  Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => {
    window.__shared.push({ keys: Object.keys(d), files: d.files });
    if (window.__shareMode === 'cancel') return Promise.reject(new DOMException('x', 'AbortError'));
    if (window.__shareMode === 'blocked') return Promise.reject(new DOMException('x', 'NotAllowedError'));
    return Promise.resolve();
  } });
`;

const OPEN_DB = `
  const request = indexedDB.open('al-omala');
  const db = await new Promise((r, j) => { request.onsuccess = () => r(request.result); request.onerror = () => j(request.error); });
`;

// Serves dist with the same security headers as the published site, and can really go away for the offline test.
const DIST = fileURLToPath(new globalThis.URL('../../dist/', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
const CSP = /Content-Security-Policy = "([^"]+)"/.exec(await readFile(`${DIST}../netlify.toml`, 'utf8'))?.[1];

class Server {
  start() {
    this.http = createServer(async (request, response) => {
      const path = normalize(decodeURIComponent(request.url.split('?')[0])).replace(/^\/+/, '') || 'index.html';
      try {
        const body = await readFile(DIST + path);
        response.writeHead(200, { 'content-type': TYPES[path.split('.').at(-1)] ?? 'application/octet-stream', 'content-security-policy': CSP, 'cache-control': 'no-cache' });
        response.end(body);
      } catch {
        response.writeHead(404).end();
      }
    });
    return new Promise((done, fail) => this.http.once('error', fail).listen(PORT, 'localhost', done));
  }
  stop() {
    this.http.close();
    this.http.closeAllConnections();
  }
}

const DAY = 86_400_000;

function sampleData() {
  const now = Date.now();
  const base = (id, daysAgo) => ({ id, createdAt: now - daysAgo * DAY, updatedAt: now - daysAgo * DAY, archived: false, deletedAt: null });
  const client = (id, brand, instagram, whatsapp, daysAgo) => ({ ...base(id, daysAgo), brand, instagram, whatsapp, notes: '', logoId: null });
  const ad = (id, clientId, product, videoId, coverId, daysAgo, more = {}) => ({
    ...base(id, daysAgo), clientId, title: '', product, kind: 'free', madeAt: now - daysAgo * DAY, cost: null, notes: '', videoId, coverId, imageIds: [], ...more,
  });
  const send = (id, clientId, adId, channel, message, daysAgo, more = {}) => ({
    ...base(id, daysAgo), clientId, adId, channel, message, followUpMessage: '', plannedAt: null, status: 'ready', sentAt: null, repliedAt: null,
    liked: null, askedPrice: null, step: 'idle', stepAt: null, stepMode: 'first', followUpAt: null, followUpManual: false, followUpOff: false,
    followUpCount: 0, lastTouchAt: null, history: [{ at: now - daysAgo * DAY, type: 'created', text: 'انضاف الإعلان' }], ...more,
  });
  const sent = (daysAgo) => ({ sentAt: now - daysAgo * DAY, lastTouchAt: now - daysAgo * DAY });
  return {
    clients: [
      client('c-luna', 'لونا', 'luna.wear', '970599123456', 9),
      client('c-zahra', 'زهرة', 'zahra_perfumes', '', 6),
      client('c-sama', 'سما للساعات الفاخرة والهدايا', 'sama.watches.official', '962791234567', 3),
    ],
    ads: [
      ad('a-dress', 'c-luna', 'فستان صيفي', 'm-video-a', 'm-cover-a', 9),
      ad('a-jacket', 'c-luna', 'جاكيت', null, 'm-cover-b', 5),
      ad('a-perfume', 'c-zahra', 'عطر', 'm-video-c', 'm-cover-c', 6),
      ad('a-watch', 'c-sama', 'ساعة', null, null, 3),
      ad('a-draft', null, '', null, 'm-cover-b', 1, { title: 'نور' }),
      ad('a-scarf', 'c-luna', 'شال', 'm-video-b', 'm-cover-b', 2),
    ],
    sends: [
      send('s-dress', 'c-luna', 'a-dress', 'whatsapp', 'مرحبا لونا 👋🏽✨\n\nعملتلكم إعلان هدية 🎬', 9, { status: 'agreed', repliedAt: now - 7 * DAY, liked: true, askedPrice: true, ...sent(8) }),
      send('s-jacket', 'c-luna', 'a-jacket', 'whatsapp', 'مرحبا لونا، هاي فيديو الجاكيت', 5),
      send('s-perfume', 'c-zahra', 'a-perfume', 'instagram', 'هلا زهرة 🌸', 6, { status: 'sent', followUpAt: now + 2 * DAY, ...sent(1) }),
      send('s-watch', 'c-sama', 'a-watch', 'whatsapp', 'مرحبا سما', 3, { status: 'scheduled', plannedAt: now - 2 * DAY }),
      send('s-scarf', 'c-luna', 'a-scarf', 'whatsapp', '', 2),
    ],
    deals: [{ ...base('d-luna', 7), clientId: 'c-luna', title: '4 فيديوهات بالشهر', price: 1200, agreed: 1000, payments: [{ id: 'p1', at: now - 5 * DAY, amount: 400 }] }],
  };
}

export async function open({ seed, isPrivate = false }) {
  const server = new Server();
  const profile = isPrivate ? 'private' : await mkdtemp(join(tmpdir(), 'al-omala-profile-'));
  const [stopDriver] = await Promise.all([startDriver(4790 + SLOT, profile), server.start()]);
  const b = await Browser.open(4790 + SLOT);
  /** Close the browser completely and open it again, like swiping the app away. */
  const restart = async () => {
    await b.close();
    await sleep(500);
    Object.assign(b, { base: (await Browser.open(4790 + SLOT)).base });
    await b.viewport(390, 844);
    await b.go(`${URL}/`);
    await ready();
    await stub();
  };
  const shot = (name) => b.shot(`${OUT}/${name}.png`);
  const stub = () => b.js(STUBS);
  const go = async (path) => {
    await b.js(`location.hash = '#/${path}'; window.dispatchEvent(new PopStateEvent('popstate'))`);
    await sleep(450);
  };
  const ready = () => b.until(() => b.find('#root > *'), 'app start');
  const reload = async () => {
    await b.reload();
    await ready();
    await stub();
    await sleep(200);
  };
  const rows = (table) => b.run(`${OPEN_DB}
    const all = await new Promise((r, j) => { const q = db.transaction(args[0]).objectStore(args[0]).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
    db.close();
    return JSON.parse(JSON.stringify(all));`, table);
  const alive = async (table) => (await rows(table)).filter((r) => !r.deletedAt);
  const patch = (table, id, change) => b.run(`${OPEN_DB}
    const store = db.transaction(args[0], 'readwrite').objectStore(args[0]);
    await new Promise((r, j) => { const g = store.get(args[1]); g.onsuccess = () => { const p = store.put({ ...g.result, ...args[2] }); p.onsuccess = r; p.onerror = () => j(p.error); }; });
    db.close();`, table, id, change);
  const day = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toDateString();
  };

  let passed = 0;
  const failures = [];
  const started = Date.now();
  setTimeout(() => {
    console.log('FAIL  part took more than 2 minutes');
    process.exit(1);
  }, 120_000).unref();
  async function step(name, work) {
    try {
      await work();
      passed += 1;
      console.log(`ok    ${name}`);
    } catch (error) {
      failures.push(name);
      console.log(`FAIL  ${name}\n      ${error.stack?.split('\n').slice(0, 5).join('\n      ')}`);
      await shot(`fail-${SLOT}-${failures.length}`).catch(() => undefined);
      // Later steps build on earlier ones, so after a few failures the rest says nothing new.
      if (failures.length === 3) await finish();
    }
  }
  async function close() {
    await b.close();
    stopDriver();
    server.stop();
    if (!isPrivate) await rm(profile, { recursive: true, force: true });
  }
  async function finish() {
    await close();
    console.log(`${passed} passed, ${failures.length} failed in ${Math.round((Date.now() - started) / 1000)}s`);
    process.exit(failures.length ? 1 : 0);
  }
  process.on('uncaughtException', async (error) => {
    console.log(`FAIL  part stopped\n      ${error.stack}`);
    await shot(`fail-${SLOT}-stop`).catch(() => undefined);
    await close();
    process.exit(1);
  });

  await b.viewport(390, 844);
  await b.go(URL);
  await ready();
  await b.until(() => b.run('return Boolean((await navigator.serviceWorker.ready).active)'), 'service worker');
  let seeded;
  if (seed) {
    const data = sampleData();
    const media = await Promise.all(['a', 'b', 'c'].flatMap((letter) => [['video', 'mp4', 'video/mp4'], ['cover', 'jpg', 'image/jpeg']].map(async ([kind, ext, type]) => ({
      id: `m-${kind}-${letter}`, kind, name: `${letter}.${ext}`, type, data: (await readFile(`${CLIPS}/${letter}.${ext}`)).toString('base64'),
    }))));
    await b.run(`${OPEN_DB}
      const [data, media] = args;
      const tx = db.transaction(['clients', 'ads', 'sends', 'deals', 'media', 'files'], 'readwrite');
      for (const [table, list] of Object.entries(data)) for (const row of list) tx.objectStore(table).put(row);
      for (const { data, ...m } of media) {
        const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: m.type });
        tx.objectStore('media').put({ ...m, size: blob.size, createdAt: Date.now() });
        tx.objectStore('files').put({ id: m.id, data: blob });
      }
      await new Promise((r, j) => { tx.oncomplete = r; tx.onerror = (e) => j(e.target.error ?? tx.error); });
      db.close();`, data, media);
    await reload();
    const pick = (table, id) => data[table].find((row) => row.id === id);
    seeded = { luna: pick('clients', 'c-luna'), dress: pick('ads', 'a-dress'), dressSend: pick('sends', 's-dress'), zahraSend: pick('sends', 's-perfume') };
  }
  await stub();
  return { b, CLIPS, URL, rows, alive, patch, go, reload, restart, shot, stub, step, day, finish, server, seeded };
}
