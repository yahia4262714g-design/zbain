// Minimal WebDriver client for WebKitGTK, the same browser engine family Safari uses.
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
const BROWSER = fileURLToPath(new URL('./webkit.py', import.meta.url));

export async function startDriver(port, profile) {
  const child = spawn('xvfb-run', ['-a', '-s', '-screen 0 900x1100x24', 'WebKitWebDriver', `--port=${port}`], {
    stdio: 'ignore', detached: true, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', WEBKIT_DISABLE_COMPOSITING_MODE: '1', PROFILE: profile },
  });
  const stop = () => {
    try {
      process.kill(-child.pid);
    } catch { /* already stopped */ }
  };
  process.on('exit', stop);
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/status`);
      return stop;
    } catch {
      await sleep(200);
    }
  }
  throw new Error('WebKitWebDriver did not start');
}

export class Browser {
  static async open(port) {
    const browser = new Browser();
    browser.port = port;
    const { sessionId } = await browser.call('POST', '/session', {
      capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: BROWSER, args: [] } } },
    });
    browser.base = `/session/${sessionId}`;
    await browser.call('POST', '/timeouts', { script: 30_000, pageLoad: 30_000, implicit: 0 });
    return browser;
  }
  base = '';
  async call(method, path, body) {
    const response = await fetch(`http://127.0.0.1:${this.port}${path === '/session' ? path : this.base + path}`, {
      method, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined, signal: AbortSignal.timeout(40_000),
    });
    const { value } = await response.json();
    if (value?.error) throw new Error(`${value.error}: ${value.message}`);
    return value;
  }
  /** Resize until the page itself (not the window) has the wanted size. */
  async viewport(width, height) {
    let w = width, h = height;
    for (let i = 0; i < 4; i++) {
      await this.call('POST', '/window/rect', { width: w, height: h });
      await sleep(250);
      const inner = await this.js('return [innerWidth, innerHeight]');
      if (inner[0] === width && inner[1] === height) return;
      w += width - inner[0];
      h += height - inner[1];
    }
    console.log('viewport is', await this.js('return [innerWidth, innerHeight]'));
  }
  go = (url) => this.call('POST', '/url', { url });
  reload = () => this.call('POST', '/refresh');
  js = (script, ...args) => this.call('POST', '/execute/sync', { script, args });
  /** Run an async function body inside the page. */
  async run(script, ...args) {
    const value = await this.call('POST', '/execute/async', {
      script: `const done = arguments[arguments.length - 1]; const args = Array.from(arguments).slice(0, -1);
        (async () => { ${script} })().then((v) => done({ v: v === undefined ? null : v }), (e) => done({ e: String(e && e.stack || e) }));`,
      args,
    });
    if (value.e) throw new Error(value.e);
    return value.v;
  }
  async until(check, what, ms = 5000) {
    const end = Date.now() + ms;
    for (;;) {
      const value = await check().catch(() => false);
      if (value) return value;
      if (Date.now() > end) throw new Error(`timeout: ${what}`);
      await sleep(80);
    }
  }
  /** Find a visible element by css, and optionally by its exact text or accessible name. */
  find = (css, text) => this.js(
    `const [css, text] = arguments;
     const seen = (el) => el.getClientRects().length > 0;
     const name = (el) => (el.getAttribute('aria-label') || el.innerText || '').trim();
     const all = [...document.querySelectorAll(css)].filter((el) => el.type === 'file' || seen(el));
     if (!text) return all.at(-1) ?? null;
     return all.find((el) => name(el) === text) ?? all.find((el) => name(el).startsWith(text)) ?? all.find((el) => name(el).includes(text)) ?? null;`,
    css, text ?? null,
  );
  async tap(text, css = 'button, a, summary, [role=button]') {
    const el = await this.until(() => this.find(css, text), `tap ${text}`);
    await this.js('arguments[0].scrollIntoView({ block: "center" })', el);
    await sleep(60);
    await this.js('arguments[0].click()', el);
    await sleep(320);
  }
  /** Set a field the way typing does, so React sees it. Looks fields up by label. */
  async fill(label, value) {
    await this.until(() => this.js(
      `const [label, value] = arguments;
       const visible = (el) => el.getClientRects().length > 0;
       const fields = [...document.querySelectorAll('input, textarea, select')].filter(visible);
       const named = (el) => [el.getAttribute('aria-label'), ...[...(el.labels ?? [])].map((l) => l.textContent), el.placeholder].filter(Boolean).join(' | ');
       const el = fields.filter((f) => named(f).includes(label)).at(-1);
       if (!el) return false;
       const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
       Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
       el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
       return true;`, label, value), `field ${label}`);
    await sleep(120);
  }
  /** Put real files into a file input. */
  async files(label, paths) {
    const files = await Promise.all(paths.map(async (path) => ({
      name: path.split('/').at(-1), data: (await readFile(path)).toString('base64'),
      type: path.endsWith('.mp4') ? 'video/mp4' : path.endsWith('.zip') ? 'application/zip' : 'image/png',
    })));
    await this.giveFiles(label, files);
  }
  async giveFiles(label, files) {
    await this.until(() => this.js(
      `const [label, files] = arguments;
       const el = [...document.querySelectorAll('input[type=file]')].filter((i) => i.getAttribute('aria-label') === label).at(-1);
       if (!el) return false;
       const transfer = new DataTransfer();
       for (const f of files) {
         const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
         transfer.items.add(new File([bytes], f.name, { type: f.type }));
       }
       el.files = transfer.files;
       el.dispatchEvent(new Event('change', { bubbles: true }));
       return true;`, label, files), `file input ${label}`);
    await sleep(300);
  }
  text = () => this.js('return document.body.innerText');
  see = (text, ms) => this.until(async () => (await this.text()).includes(text), `see "${text}"`, ms);
  async shot(path) {
    await sleep(350);
    await writeFile(path, Buffer.from(await this.call('GET', '/screenshot'), 'base64'));
  }
  close = () => this.call('DELETE', '').catch(() => undefined);
}
