// Walks through the whole app in WebKit at iPhone size. The parts run at the same time.
// Usage: npm run build && npm run test:e2e            (all parts)
//        OUT=/folder node tests/e2e/run.mjs library   (one part, screenshots in /folder)
// Needs: ffmpeg, xvfb and WebKitWebDriver (Debian/Ubuntu package webkit2gtk-driver).
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ALL = ['journey', 'library', 'reminders', 'data', 'private'];
const wanted = process.argv.slice(2);
const parts = wanted.length ? wanted : ALL;
const OUT = process.env.OUT ?? 'test-output';
mkdirSync(OUT, { recursive: true });

// Sample clips are made on the fly, so no video ever lives in the repository.
const CLIPS = mkdtempSync(join(tmpdir(), 'al-omala-clips-'));
for (const [name, from, to] of [['a', '0xe8d5b7', '0x7a4b2a'], ['b', '0x1d2b3a', '0x9fb8c9'], ['c', '0x8a2f3c', '0xf0c9b5']]) {
  const video = join(CLIPS, `${name}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `gradients=s=720x1280:c0=${from}:c1=${to}:x0=0:y0=0:x1=720:y1=1280:d=2:r=25`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '0.5', '-i', video, '-frames:v', '1', join(CLIPS, `${name}.jpg`)]);
}

const codes = await Promise.all(parts.map((part) => new Promise((done) => {
  const child = spawn(process.execPath, [new URL(`./parts/${part}.mjs`, import.meta.url).pathname], {
    env: { ...process.env, OUT, CLIPS, SLOT: String(ALL.indexOf(part)) },
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  child.on('close', (code) => {
    console.log(`\n== ${part}\n${output.trim()}`);
    done(code);
  });
})));
process.exit(codes.some(Boolean) ? 1 : 0);
