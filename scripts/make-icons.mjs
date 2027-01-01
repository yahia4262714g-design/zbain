// Renders the PNG icons and the iPhone splash screens from public/icons/icon.svg.
// Usage: node scripts/make-icons.mjs  (needs Playwright with Chromium)
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const svg = await readFile('public/icons/icon.svg', 'utf8');
const mark = svg.replace(/<rect[^>]*\/>/, '');
const browser = await chromium.launch();

async function shot(path, width, height, scale, html) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(`<style>*{margin:0}body{width:100vw;height:100vh;overflow:hidden}svg{display:block}</style>${html}`);
  await page.screenshot({ path });
  await page.close();
}

const full = (size) => `<div style="width:${size}px;height:${size}px">${svg}</div>`;
await shot('public/icons/apple-touch-icon.png', 180, 180, 1, full(180));
await shot('public/icons/icon-192.png', 192, 192, 1, full(192));
await shot('public/icons/icon-512.png', 512, 512, 1, full(512));

// width, height (CSS pixels) and pixel ratio of every iPhone that runs a supported iOS.
const phones = [
  [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3],
  [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [420, 912, 3], [440, 956, 3],
];
const links = [];
for (const [w, h, r] of phones) {
  for (const theme of ['light', 'dark']) {
    const name = `splash/${w}x${h}@${r}-${theme}.png`;
    const background = theme === 'dark' ? '#11180c' : '#f2f6ec';
    const art = theme === 'dark' ? mark.replace('#1f3312', '#8fc65b') : mark.replace('#f8fbf2', '#8fc65b');
    await shot(`public/${name}`, w, h, r,
      `<div style="background:${background};width:100%;height:100%;display:grid;place-items:center"><div style="width:148px">${art}</div></div>`);
    links.push(
      `    <link rel="apple-touch-startup-image" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait) and (prefers-color-scheme: ${theme})" href="/${name}" />`,
    );
  }
}
await browser.close();

const html = await readFile('index.html', 'utf8');
const block = `<!-- splash -->\n${links.join('\n')}\n    <!-- /splash -->`;
await writeFile('index.html', html.replace(/<!-- splash -->(?:[\s\S]*<!-- \/splash -->)?/, block));
console.log(`done: ${links.length} splash screens`);
