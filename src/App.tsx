import { Clapperboard, Plus, Settings as SettingsIcon, Sun, Users } from 'lucide-react';
import { Component, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { buildToday } from './lib/rules.ts';
import { useData } from './lib/data.tsx';
import { endOfDay, startOfDay } from './lib/dates.ts';
import { IN_CLAUDE } from './lib/platform.ts';
import { navigate, savedScroll, useRoute, type Route } from './lib/router.ts';
import { applyTheme } from './lib/settings.ts';
import { cx, Overlays } from './components/ui.tsx';
import { AdDetail } from './screens/AdDetail.tsx';
import { AdEdit } from './screens/AdEdit.tsx';
import { Ads, type Filter } from './screens/Ads.tsx';
import { Backup } from './screens/Backup.tsx';
import { ClientDetail } from './screens/ClientDetail.tsx';
import { Clients } from './screens/Clients.tsx';
import { QuickAdd } from './screens/QuickAdd.tsx';
import { SendScreen } from './screens/Send.tsx';
import { Settings } from './screens/Settings.tsx';
import { Templates } from './screens/Templates.tsx';
import { Today } from './screens/Today.tsx';

const TABS = [
  { path: 'today', label: 'اليوم', Icon: Sun },
  { path: 'ads', label: 'الإعلانات', Icon: Clapperboard },
  { path: 'clients', label: 'العملاء', Icon: Users },
  { path: 'settings', label: 'الإعدادات', Icon: SettingsIcon },
];

function Screen({ route }: { route: Route }) {
  const { name, id, query } = route;
  switch (name) {
    case 'ads': return <Ads filter={(query.get('f') as Filter) ?? 'all'} />;
    case 'clients': return <Clients filter={(query.get('f') as 'all') ?? 'all'} />;
    case 'settings': return <Settings />;
    case 'templates': return <Templates />;
    case 'backup': return <Backup />;
    case 'new': return <QuickAdd draftId={query.get('draft')} clientId={query.get('client')} />;
    case 'ad': if (id) return <AdDetail id={id} sendId={query.get('send')} />; break;
    case 'edit': if (id) return <AdEdit id={id} />; break;
    case 'client': if (id) return <ClientDetail id={id} />; break;
    case 'send': if (id) return <SendScreen id={id} mode={query.get('mode') === 'followup' ? 'followup' : 'first'} />; break;
  }
  return <Today />;
}

export function App() {
  const route = useRoute();
  const { settings } = useData();
  const isTab = TABS.some((tab) => tab.path === route.name) || route.name === 'client';
  // A filter change keeps the same screen, so it must not replay the entrance or jump to the top.
  const key = `${route.name}/${route.id ?? ''}`;

  // In braces: newer browsers return a promise from scrollTo, and React would call it as a cleanup.
  useLayoutEffect(() => {
    window.scrollTo(0, savedScroll(route.path));
  }, [key]);

  useEffect(() => {
    applyTheme(settings.theme);
    const media = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme(settings.theme);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [settings.theme]);

  return (
    <>
      <ErrorBoundary key={key}><Screen route={route} /></ErrorBoundary>
      {isTab && <TabBar active={route.name === 'client' ? 'clients' : route.name} />}
      <UpdateNotice />
      <Overlays onBackup={() => navigate('backup')} />
    </>
  );
}

function TabBar({ active }: { active: string }) {
  const { activeSends, settings } = useData();
  const lists = buildToday(activeSends, settings, startOfDay(Date.now()), endOfDay(Date.now()));
  const due = lists.late.length + lists.today.length + lists.followUps.length + lists.unanswered.length;
  const tab = ({ path, label, Icon }: (typeof TABS)[number]) => (
    <li key={path} className="flex-1">
      <button
        type="button" aria-current={active === path ? 'page' : undefined} onClick={() => active !== path && navigate(path)}
        className={cx('relative flex min-h-[58px] w-full flex-col items-center justify-center gap-1', active === path ? 'text-accent-ink' : 'text-muted')}
      >
        <Icon size={24} strokeWidth={active === path ? 2.3 : 1.8} />
        <span className={cx('text-[12px] leading-none', active === path && 'font-semibold')}>{label}</span>
        {path === 'today' && due > 0 && (
          <span className="absolute top-1 start-1/2 ms-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-honey px-1 text-[11px] leading-none font-bold text-[#2e1f02]">
            {due}<span className="sr-only"> بدها شغل</span>
          </span>
        )}
      </button>
    </li>
  );
  return (
    <nav
      aria-label="التنقل" className="fixed inset-x-0 bottom-0 z-30 border-t border-line pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      style={{ background: 'var(--bar)' }}
    >
      <ul className="mx-auto flex max-w-[560px] items-center px-2">
        {TABS.slice(0, 2).map(tab)}
        <li className="flex w-[76px] flex-none justify-center">
          <button
            type="button" aria-label="ضيف إعلان وعميل" onClick={() => navigate('new')}
            className="-mt-5 grid size-[60px] place-items-center rounded-[30px_30px_30px_10px] bg-accent text-on-accent shadow-lg shadow-black/15 transition-transform active:scale-95"
          >
            <Plus size={30} strokeWidth={2.4} />
          </button>
        </li>
        {TABS.slice(2).map(tab)}
      </ul>
    </nav>
  );
}

/** A new version waits until the user accepts it, so an update never interrupts a message being written. */
function UpdateNotice() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const onUpdate = (event: Event) => setWaiting((event as CustomEvent<ServiceWorker>).detail);
    window.addEventListener('app-update', onUpdate);
    return () => window.removeEventListener('app-update', onUpdate);
  }, []);
  if (!waiting) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-[calc(env(safe-area-inset-top)+10px)]">
      <div className="toast flex w-full max-w-[520px] items-center gap-2 rounded-2xl bg-ink py-1.5 ps-5 pe-2 text-bg shadow-xl">
        <span className="flex-1">في تحديث جديد للتطبيق</span>
        <button type="button" className="min-h-11 px-3 opacity-70" onClick={() => setWaiting(null)}>بعدين</button>
        <button type="button" className="min-h-11 rounded-xl px-3 font-semibold text-honey" onClick={() => waiting.postMessage('update')}>حدّث</button>
      </div>
    </div>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  restart = () => {
    navigate('today', { replace: true });
    // Inside Claude the page cannot load itself again.
    if (IN_CLAUDE) this.setState({ failed: false });
    else location.reload();
  };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page text-center">
        <h1 className="mt-24 text-2xl font-bold">صار خطأ بهالشاشة</h1>
        <p className="mt-2 text-muted">بياناتك محفوظة. ارجع لليوم وجرّب مرة تانية.</p>
        <button type="button" className="btn btn-main btn-big mx-auto mt-6 w-full max-w-72" onClick={this.restart}>
          رجوع لليوم
        </button>
      </main>
    );
  }
}
