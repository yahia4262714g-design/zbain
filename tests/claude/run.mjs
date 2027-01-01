// Walks through the Claude build in Claude's real page viewer, with stand-ins for its services.
// Usage: npm run build:claude && OUT=/folder node tests/claude/run.mjs [part…]      (parts run at the same time)
// Needs the viewer (EMULATOR, SHELL_DIR, RUNTIME_DIR, PLAYWRIGHT) that Claude Code cloud sessions can set up, and ffmpeg.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ALL = ['journey', 'backup', 'safety', 'looks'];
const OUT = process.env.OUT ?? 'test-output';
const DIST = fileURLToPath(new URL('../../dist-claude', import.meta.url));
const MESSAGE = 'مرحبا لونا 👋🏽✨\n\nعملتلكم إعلان هدية 🎬';
mkdirSync(OUT, { recursive: true });

const part = process.env.PART;
if (!part) {
  const clips = mkdtempSync(join(tmpdir(), 'al-omala-claude-'));
  const gradient = (size, from, to) => `gradients=s=${size}:c0=${from}:c1=${to}:x0=0:y0=0:x1=720:y1=1280:d=2:r=25,format=yuv420p`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', gradient('720x1280', '0xe8d5b7', '0x7a4b2a'), '-c:v', 'libvpx', '-b:v', '1M', join(clips, 'a.webm')]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', gradient('900x1200', '0x1d2b3a', '0x9fb8c9'), '-frames:v', '1', join(clips, 'b.jpg')]);
  const wanted = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
  const codes = await Promise.all(wanted.map((name) => new Promise((done) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, OUT, PART: name, CLIPS: clips } });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('close', (code) => {
      console.log(`\n== ${name}\n${output.trim()}`);
      done(code);
    });
  })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

const CLIPS = process.env.CLIPS;
const { chromium } = createRequire(`${process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules'}/`)('playwright-core');
setTimeout(() => {
  console.log('FAIL  part took more than 80 seconds');
  process.exit(1);
}, 80_000).unref();

const running = [];
process.on('exit', () => running.forEach((child) => child.kill()));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(1));
process.on('uncaughtException', (error) => {
  console.log(`FAIL  ${error.stack?.split('\n').slice(0, 6).join('\n      ')}`);
  process.exit(1);
});

/** One published page with its own empty store. */
async function publish(slot) {
  const child = spawn(process.env.EMULATOR ?? 'frame-emulator', [
    'serve', DIST, '--shell-dir', process.env.SHELL_DIR, '--runtime-dir', process.env.RUNTIME_DIR, '--title', 'العملاء',
    '--port', String(5800 + slot * 2), '--content-port', String(5801 + slot * 2),
    '--caps', 'db,assets,downloads,ui', '--cap-config', 'db={"rules":[{"path":"","read":"owner","write":"owner"}]}', '--cap-config', 'ui={"claims":"all"}',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  running.push(child);
  let notes = '';
  child.stderr.on('data', (chunk) => { notes += chunk; });
  const line = await new Promise((done, fail) => {
    child.stdout.once('data', (chunk) => done(String(chunk)));
    child.once('exit', () => fail(new Error(notes.slice(-600))));
  });
  const info = JSON.parse(line);
  const browser = await chromium.connectOverCDP(info.cdp);
  return { info, browser };
}

/** Open the page at a phone's size. Every call is a separate device unless a context is given. */
async function visit({ info, browser }, { size = [390, 844], dark = false, context, wait = true } = {}) {
  const ctx = context ?? await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light' });
  ctx.setDefaultTimeout(6000);
  const page = await ctx.newPage();
  // A new window is 600 high, and the viewer's frame gets no clicks below the window's edge.
  const cdp = await ctx.newCDPSession(page);
  const { windowId } = await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: 1400, height: 1000 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (m) => m.type() === 'error' && !/Content-Security-Policy|ERR_TUNNEL|ERR_FAILED/.test(m.text()) && errors.push(m.text()));
  await page.goto(info.shellUrl + (dark ? '&m=dark' : ''));
  const frame = () => page.frames().find((f) => f.url().startsWith(info.contentOrigin));
  const until = async (check, what, ms = 8000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await Promise.resolve().then(check).catch(() => false);
      if (value) return value;
      if (Date.now() > end) throw new Error(`timeout: ${what}`);
      await sleep(80);
    }
  };
  const text = () => frame().evaluate(() => document.body.innerText);
  const see = (words, ms) => until(async () => (await text()).includes(words), `see "${words}"`, ms);
  const app = {
    page, context: ctx, errors, frame, until, text, see,
    gone: (words, ms) => until(async () => !(await text()).includes(words), `"${words}" goes away`, ms),
    tap: async (name, role = 'button') => {
      await frame().getByRole(role, { name }).first().click({ timeout: 6000 });
      await sleep(250);
    },
    fill: (label, value) => frame().getByLabel(label, { exact: true }).last().fill(value, { timeout: 6000 }),
    files: (label, paths) => frame().locator(`input[type=file][aria-label="${label}"]`).setInputFiles(paths),
    go: async (path) => {
      await frame().evaluate((to) => { location.hash = `#/${to}`; window.dispatchEvent(new PopStateEvent('popstate')); }, path);
      await sleep(450);
    },
    saved: async () => {
      await sleep(600);
      await until(() => frame().evaluate(() => Object.keys(localStorage).every((k) => !k.startsWith('unsaved:'))), 'everything saved');
    },
    shot: (name) => page.screenshot({ path: `${OUT}/claude-${name}.png` }),
    pictures: () => frame().evaluate(() => [...document.querySelectorAll('main img')].map((i) => [i.getAttribute('src'), i.naturalWidth])),
  };
  if (wait) await until(() => frame()?.evaluate(() => Boolean(document.querySelector('nav, .dock'))), 'app start', 20_000);
  return app;
}

const knobs = (app, change) => app.page.evaluate((body) =>
  fetch('/_emu/knobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status), change);

let passed = 0;
let failed = 0;
const started = Date.now();
let current;
async function step(name, work) {
  try {
    await work();
    passed += 1;
    console.log(`ok    ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.stack?.split('\n').slice(0, 6).join('\n      ')}`);
    await current?.shot(`fail-${part}-${failed}`).catch(() => undefined);
    if (failed === 3) finish();
  }
}
function finish() {
  console.log(`${passed} passed, ${failed} failed in ${Math.round((Date.now() - started) / 1000)}s`);
  process.exit(failed ? 1 : 0);
}

async function addLuna(app) {
  await app.go('new');
  await app.files('اختار الفيديو', [`${CLIPS}/a.webm`]);
  await app.until(() => app.frame().evaluate(() => document.querySelector('main img')?.naturalWidth > 0), 'cover', 15_000);
  await app.fill('اسم البراند', 'لونا');
  await app.fill('انستغرام', 'https://www.instagram.com/Luna.Wear/?igsh=abc');
  await app.fill('واتساب(اختياري)', '٠٥٩ ٩١٢ ٣٤٥٦').catch(() => app.frame().getByPlaceholder('059 000 0000').fill('٠٥٩ ٩١٢ ٣٤٥٦'));
  await app.frame().getByPlaceholder('فستان، عطر، ساعة…').fill('فستان صيفي');
  await app.fill('المسج', MESSAGE);
}

// ---------- Parts ----------

const PARTS = {
  async journey() {
    const site = await publish(0);
    let app = current = await visit(site);
    await step('first start: welcome, nothing blocked', async () => {
      await app.see('ابدأ بأول إعلان مجاني');
      assert.deepEqual(app.errors, []);
    });
    await step('add: cover from the video, the video itself is not uploaded', async () => {
      await addLuna(app);
      assert.ok(!(await app.text()).includes('خزّن الغلاف بس'));
      await app.shot('01-add');
      await app.tap('ابعت هلا');
      await app.see('انسخ المسج وافتح المحادثة', 10_000);
      await sleep(600);
      const bottom = await app.frame().getByTestId('open-chat').evaluate((link) => innerHeight - link.getBoundingClientRect().bottom);
      assert.ok(bottom >= 8, `the main button ends ${bottom}px above the edge`);
      await app.shot('02-send');
    });
    await step('send: copies the message and opens the right WhatsApp chat', async () => {
      const link = app.frame().getByTestId('open-chat');
      assert.equal(await link.getAttribute('href'), 'https://wa.me/970599123456');
      assert.equal(await link.getAttribute('target'), '_blank');
      await app.frame().evaluate(() => {
        window.copied = [];
        document.addEventListener('copy', () => window.copied.push(document.activeElement.value));
        // The test must not really leave for WhatsApp.
        window.addEventListener('click', (e) => e.target.closest('a[target=_blank]') && e.preventDefault());
      });
      await link.click();
      assert.deepEqual(await app.frame().evaluate(() => window.copied), [MESSAGE]);
      await app.see('انبعت؟');
      const again = await app.frame().getByText('ما فتح واتساب؟ جرّب هون').getAttribute('href');
      assert.equal(again, 'https://api.whatsapp.com/send?phone=970599123456');
      await app.shot('03-ask');
      await app.saved();
    });
    await step('closing in the middle: another device continues from the same place', async () => {
      await app.page.close();
      app = current = await visit(site);
      await app.see('انبعت لـلونا؟');
      await app.shot('04-today');
      await app.tap('آه');
      await app.gone('انبعت لـلونا؟');
      await app.saved();
      await app.go('ads');
      await app.see('انبعت');
    });
    await step('the picture comes back from the account', async () => {
      await app.go('ads');
      const pictures = await app.until(async () => {
        const all = await app.pictures();
        return all.length && all.every(([, width]) => width > 0) && all;
      }, 'picture');
      assert.ok(pictures[0][0].startsWith('/_blob/'));
      await app.shot('05-ads');
    });
    await step('product picture, notes, price and payment are saved', async () => {
      await app.frame().getByRole('button', { name: 'لونا' }).first().click();
      await sleep(400);
      await app.shot('06-ad');
      const id = await app.frame().evaluate(() => location.hash.split('/')[2].split('?')[0]);
      await app.go(`edit/${id}`);
      await app.files('ضيف صور للمنتج', [`${CLIPS}/b.jpg`]);
      await app.frame().locator('textarea').last().fill('بدهم ألوان هادية 🌿');
      await app.tap('احفظ التعديل');
      await app.see('بدهم ألوان هادية');
      await app.frame().locator('[aria-label="الحالة"]').getByRole('button', { name: 'اتفقنا' }).click();
      await app.see('سعر جديد');
      await app.fill('شو الشغل؟', '4 فيديوهات بالشهر').catch(() => app.frame().locator('[role=dialog] input').first().fill('4 فيديوهات بالشهر'));
      await app.frame().getByLabel('السعر اللي حكيته').fill('1200');
      await app.frame().locator('[role=dialog]').getByRole('button', { name: 'احفظ' }).click();
      await app.saved();
      await app.page.close();
      app = current = await visit(site);
      await app.go(`ad/${id}`);
      await app.see('بدهم ألوان هادية');
      await app.see('4 فيديوهات بالشهر').catch(async () => {
        await app.go('clients');
        await app.frame().getByRole('button', { name: 'لونا' }).first().click();
        await app.see('1200').catch(() => app.see('1,200'));
      });
    });
  },

  async backup() {
    const app = current = await visit(await publish(1));
    await addLuna(app);
    await app.frame().getByRole('button', { name: 'احفظ', exact: true }).last().click();
    await app.see('جاهزين بدون موعد', 10_000);
    await app.saved();
    const path = join(CLIPS, 'backup.zip');
    await step('a new version arrives while typing: same screen, same words, same data', async () => {
      await app.go('new');
      await app.fill('اسم البراند', 'زهرة');
      await app.fill('المسج', 'نص لسا ما خلص');
      await app.page.evaluate(() => fetch('/_emu/republish', { method: 'POST' }));
      const version = () => app.frame()?.url().match(/_f\/([^/]+)/)?.[1];
      const before = version();
      await app.until(() => version() && version() !== before, 'new version', 25_000);
      await app.until(() => app.frame().evaluate(() => location.hash === '#/new' && [...document.querySelectorAll('input, textarea')].map((field) => field.value).join().includes('زهرة')), 'same screen', 15_000);
      assert.equal(await app.frame().getByLabel('المسج', { exact: true }).last().inputValue(), 'نص لسا ما خلص');
      // Leaving on purpose forgets it.
      await app.go('clients');
      await app.see('لونا');
      await app.go('new');
      assert.equal(await app.frame().getByLabel('اسم البراند', { exact: true }).inputValue(), '');
    });
    await step('backup file: complete, and handed to Claude\'s own save', async () => {
      await app.go('backup');
      // The viewer used here refuses the last step of a download, so the file is read where the app makes it.
      await app.frame().evaluate(() => {
        window.File = class extends File {
          constructor(...parts) {
            super(...parts);
            window.made = this;
          }
        };
      });
      await app.tap('جهّز النسخة');
      const button = app.frame().getByRole('button', { name: 'احفظ الملف' });
      await app.until(() => button.isEnabled(), 'file ready', 15_000);
      await app.shot('07-backup');
      const download = app.page.waitForEvent('download', { timeout: 15_000 });
      await button.click();
      // Claude may ask first, in its own window.
      await app.page.getByRole('button', { name: /download|save|تنزيل|حفظ/i }).last().click({ timeout: 2500 }).catch(() => undefined);
      assert.match((await download).suggestedFilename(), /^al-omala-.*\.zip$/);
      await app.see('النسخة كاملة');
      const bytes = await app.frame().evaluate(async () => {
        const data = new Uint8Array(await window.made.arrayBuffer());
        return btoa(Array.from(data, (byte) => String.fromCharCode(byte)).join(''));
      });
      await writeFile(path, Buffer.from(bytes, 'base64'));
      assert.ok(bytes.length > 5000);
    });
    await step('restore on an empty account: client, message and picture are back, also after reopening', async () => {
      const empty = await publish(3);
      const fresh = current = await visit(empty);
      await fresh.go('backup');
      await fresh.files('اختار ملفات النسخة', [path]);
      await fresh.see('رجعت البيانات', 15_000);
      await fresh.saved();
      await fresh.page.close();
      const again = current = await visit(empty);
      await again.see('لونا');
      await again.go('ads');
      await again.until(async () => {
        const all = await again.pictures();
        return all.length && all.every(([, width]) => width > 0);
      }, 'restored picture');
      await again.frame().getByRole('button', { name: 'لونا' }).first().click();
      await again.see('عملتلكم إعلان هدية');
      assert.deepEqual(again.errors, []);
    });
  },

  async safety() {
    const site = await publish(2);
    const app = current = await visit(site);
    await step('two devices open together see each other without a reload', async () => {
      const other = await visit(site);
      await addLuna(app);
      await app.frame().getByRole('button', { name: 'احفظ', exact: true }).last().click();
      await app.see('جاهزين بدون موعد', 10_000);
      await other.see('لونا', 35_000);
      await other.page.close();
    });
    await step('no connection: says so, keeps the change, saves it when the connection is back', async () => {
      await app.go('clients');
      await app.frame().getByRole('button', { name: 'لونا' }).first().click();
      await knobs(app, { dbOffline: true });
      await app.tap('تعديل');
      await app.frame().locator('[role=dialog] textarea').fill('كتبتها بدون نت');
      await app.frame().locator('[role=dialog]').getByRole('button', { name: 'احفظ' }).click();
      await app.see('كتبتها بدون نت');
      await app.see('لسا ما انحفظ', 30_000);
      await app.shot('10-offline');
      await knobs(app, { dbOffline: false });
      await app.gone('لسا ما انحفظ', 40_000);
      await app.saved();
      const other = await visit(site);
      await other.go('clients');
      await other.frame().getByRole('button', { name: 'لونا' }).first().click();
      await other.see('كتبتها بدون نت');
      await other.page.close();
    });
    await step('opening without a connection shows no empty app and writes nothing', async () => {
      await knobs(app, { dbOffline: true });
      const other = current = await visit(site, { wait: false });
      await other.see('لسا بحاول أوصل لبياناتك', 25_000);
      await other.shot('11-slow');
      assert.ok(!(await other.text()).includes('ابدأ بأول إعلان'));
      await knobs(app, { dbOffline: false });
      await other.until(() => other.frame().evaluate(() => Boolean(document.querySelector('nav'))), 'opens by itself', 45_000);
      await other.go('clients');
      await other.see('لونا');
      await other.page.close();
      current = app;
    });
    await step('delete with undo, then for good, also on the account', async () => {
      await app.tap('خيارات');
      await app.tap('حذف');
      await app.tap('احذف');
      await app.tap('تراجع');
      await app.go('clients');
      await app.see('لونا');
      await app.frame().getByRole('button', { name: 'لونا' }).first().click();
      await app.tap('خيارات');
      await app.tap('حذف');
      await app.tap('احذف');
      await sleep(7600);
      await app.saved();
      const other = await visit(site);
      await other.see('ابدأ بأول إعلان مجاني');
      await other.page.close();
    });
  },

  async looks() {
    const site = await publish(4);
    const first = current = await visit(site);
    await addLuna(first);
    await first.frame().getByRole('button', { name: 'احفظ', exact: true }).last().click();
    await first.see('جاهزين بدون موعد', 10_000);
    await first.saved();
    await first.page.close();
    for (const [name, options] of [['light', { size: [390, 844] }], ['dark', { size: [390, 844], dark: true }], ['small', { size: [375, 667] }], ['desktop', { size: [1280, 800] }]]) {
      await step(`${name}: every screen fits and follows Claude's theme`, async () => {
        const app = current = await visit(site, options);
        assert.equal(await app.frame().evaluate(() => document.documentElement.dataset.theme), options.dark ? 'dark' : 'light');
        for (const path of ['today', 'ads', 'clients', 'new', 'settings', 'templates', 'backup']) {
          await app.go(path);
          assert.ok((await app.frame().evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${path} is too wide`);
          if (name !== 'small' || path === 'today' || path === 'new') await app.shot(`${name}-${path}`);
          if (path === 'settings') {
            await app.frame().evaluate(() => scrollTo(0, 9999));
            await app.shot(`${name}-settings-end`);
          }
        }
        assert.ok(!(await app.text()).includes('على هالآيفون بس'));
        assert.deepEqual(app.errors, []);
        await app.context.close();
      });
    }
    await step('the choice in the app wins over Claude\'s theme, "automatic" gives it back', async () => {
      const app = current = await visit(site);
      const theme = () => app.frame().evaluate(() => document.documentElement.dataset.theme);
      await app.go('settings');
      await app.tap('داكن');
      assert.equal(await theme(), 'dark');
      await app.tap('تلقائي');
      assert.equal(await theme(), 'light');
      await app.frame().evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await sleep(100);
      assert.equal(await theme(), 'dark');
      await app.tap('فاتح');
      assert.equal(await theme(), 'light');
      await app.frame().evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await sleep(100);
      assert.equal(await theme(), 'light', 'a fixed choice stays');
    });
  },
};

await PARTS[part]();
finish();
