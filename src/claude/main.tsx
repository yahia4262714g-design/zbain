import './memory-db.ts';
import { CloudOff, LoaderCircle } from 'lucide-react';
import { StrictMode, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import { Growth } from '../components/icons.tsx';
import '../index.css';
import { prepareApp } from '../lib/actions.ts';
import { setCloud } from '../lib/cloud.ts';
import { DataProvider } from '../lib/data.tsx';
import { navigate, useRoute } from '../lib/router.ts';
import { host, openCloud, openRemote, type HotData } from './host.ts';
import { Sync, type Problem } from './sync.ts';

// The app as a page inside Claude: records and pictures live in the page's own store, private to its owner.

const root = createRoot(document.getElementById('root')!);

function Message({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <main className="page flex min-h-dvh flex-col items-center justify-center text-center">
      <Growth stage={4} size={104} />
      <h1 className="mt-5 text-2xl font-bold">{title}</h1>
      <p className="mt-2 max-w-72 text-muted">{body}</p>
      {children}
    </main>
  );
}

function Opening() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Message
      title={slow ? 'لسا بحاول أوصل لبياناتك' : 'بجيب بياناتك…'}
      body={slow ? 'شيّك على النت وخلّي الصفحة مفتوحة. بياناتك محفوظة بحسابك.' : 'ثواني وبنبلّش.'}
    >
      <LoaderCircle size={28} className="mt-6 animate-spin text-accent" />
    </Message>
  );
}

const PROBLEMS: Record<Problem, string> = {
  waiting: 'في تعديل لسا ما انحفظ. خلّي الصفحة مفتوحة وشيّك على النت.',
  full: 'المساحة مليانة وآخر تعديل ما انحفظ. احذف إشي قديم.',
  refused: 'آخر تعديل ما انقبل. جرّب تقصّر المسج أو الملاحظات.',
  closed: 'انقطع الحفظ. سكّر الصفحة وافتحها من جديد.',
};

/** Quiet while everything is saved. Speaks up only when a change is really waiting. */
function SaveStatus({ sync }: { sync: Sync }) {
  const { unsaved, problem } = useSyncExternalStore(sync.subscribe, sync.getState);
  const [late, setLate] = useState(false);
  const busy = unsaved > 0;
  useEffect(() => {
    setLate(false);
    if (!busy) return;
    const timer = setTimeout(() => setLate(true), 6000);
    return () => clearTimeout(timer);
  }, [busy]);
  const text = problem ? PROBLEMS[problem] : late ? PROBLEMS.waiting : null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center px-4 pt-[calc(env(safe-area-inset-top)+8px)]">
      {text && (
        <p className="toast flex max-w-[520px] items-center gap-3 rounded-2xl bg-honey-soft px-4 py-3 text-[15px] text-honey-ink shadow-xl">
          <CloudOff size={20} className="flex-none" />{text}
        </p>
      )}
    </div>
  );
}

const LAST = 'last-screen';

/** Claude may load the page again at any time, for example for a new version. It then opens on the same screen. */
function RememberScreen() {
  const { path } = useRoute();
  useEffect(() => {
    try {
      sessionStorage.setItem(LAST, path);
    } catch {
      // Only a convenience.
    }
  }, [path]);
  return null;
}

function lastScreen() {
  try {
    return sessionStorage.getItem(LAST);
  } catch {
    return null;
  }
}

async function start(previous: HotData) {
  root.render(<Opening />);
  let sync: Sync | undefined;
  try {
    const [remote, cloud] = await Promise.all([openRemote(), openCloud()]);
    if (!remote) throw new Error('the store is not available in this view');
    setCloud(cloud);
    sync = new Sync(remote);
    await sync.load();
    await prepareApp();
    sync.start();
  } catch (error) {
    console.error(error);
    sync?.stop();
    root.render(
      <Message title="ما قدرت أفتح بياناتك" body="تأكد إنك داخل بحسابك وإن النت شغّال. بياناتك بمكانها وما راح منها إشي.">
        <button type="button" className="btn btn-main btn-big mt-6 w-full max-w-72" onClick={() => void start(previous)}>جرّب مرة تانية</button>
      </Message>,
    );
    return;
  }
  const running = sync;
  const path = previous.path || lastScreen();
  if (path && !location.hash) navigate(path, { replace: true });
  host?.hot?.snapshot?.(() => ({ path: location.hash.replace(/^#\/?/, '') }));
  addEventListener('online', running.kick);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && running.kick());
  root.render(
    <StrictMode>
      <DataProvider loading={null}><App /></DataProvider>
      <SaveStatus sync={running} />
      <RememberScreen />
    </StrictMode>,
  );
}

const hot = host?.hot;
if (hot?.ready) hot.ready((data) => void start(data ?? {}));
else void start(hot?.data ?? {});
