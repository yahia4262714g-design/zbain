import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the exact list of files the app needs offline. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      // Splash screens are fetched by iOS during installation, so they do not need to be cached.
      const publicFiles = (readdirSync('public', { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && !entry.parentPath.includes('splash'))
        .map((entry) => `${entry.parentPath}/${entry.name}`.replace('public/', ''));
      const files = [...Object.keys(bundle).filter((f) => f !== 'index.html'), ...publicFiles].sort();
      const hash = createHash('sha256');
      for (const file of Object.values(bundle)) hash.update(file.type === 'chunk' ? file.code : file.source);
      for (const file of publicFiles) hash.update(readFileSync(`public/${file}`));
      const source = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 10))
        .replace('__FILES__', JSON.stringify(['./', ...files]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Only the app's own files may run or load. Kept in the page because GitHub Pages has no header settings. */
const CSP = [
  "default-src 'self'", "img-src 'self' blob: data:", "media-src 'self' blob:", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
  "connect-src 'self' blob:", "base-uri 'self'", "form-action 'none'",
].join('; ');

const securityMeta = (): Plugin => ({
  name: 'security-meta',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
});

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), serviceWorker(), securityMeta()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: 'safari16.4', assetsInlineLimit: 0 },
});
