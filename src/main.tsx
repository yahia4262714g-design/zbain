import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './index.css';
import { prepareApp } from './lib/actions.ts';
import { DataProvider } from './lib/data.tsx';

const root = createRoot(document.getElementById('root')!);

prepareApp().then(
  () =>
    root.render(
      <StrictMode>
        <DataProvider loading={null}><App /></DataProvider>
      </StrictMode>,
    ),
  (error: unknown) => {
    console.error(error);
    root.render(
      <main className="page text-center">
        <h1 className="mt-24 text-2xl font-bold">ما قدر التطبيق يفتح البيانات</h1>
        <p className="mt-2 text-muted">سكّر التطبيق وافتحه. إذا كنت بالتصفح الخاص، افتحه بصفحة عادية.</p>
        <button type="button" className="btn btn-main btn-big mx-auto mt-6 w-full max-w-72" onClick={() => location.reload()}>جرّب مرة تانية</button>
      </main>,
    );
  },
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const announce = (worker: ServiceWorker) => window.dispatchEvent(new CustomEvent('app-update', { detail: worker }));
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((registration) => {
    if (registration.waiting && hadController) announce(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) announce(worker);
      });
    });
    // Installed apps stay open for days, so look for an update each time the app comes back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => undefined);
    });
  }, console.error);

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}
