import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { db } from './db.ts';
import { getSettings } from './settings.ts';
import { latestSendByAd } from './status.ts';
import type { Ad, Client, Deal, SendRecord, Settings, Template } from './types.ts';

export interface AppData {
  /** Everything that was not deleted, archived records included. */
  clients: Client[];
  ads: Ad[];
  sends: SendRecord[];
  deals: Deal[];
  templates: Template[];
  settings: Settings;
  clientById: Map<string, Client>;
  adById: Map<string, Ad>;
  latest: Map<string, SendRecord>;
  /** Without archived ads, and without ads of archived clients. */
  activeAds: Ad[];
  activeSends: SendRecord[];
}

const Context = createContext<AppData | null>(null);

// Only text records are loaded here. Videos and pictures stay in the database until they are shown.
async function load() {
  const [clients, ads, sends, deals, templates, settings] = await Promise.all([
    db.clients.toArray(), db.ads.toArray(), db.sends.toArray(), db.deals.toArray(), db.templates.toArray(), getSettings(),
  ]);
  const alive = <T extends { deletedAt: number | null }>(rows: T[]) => rows.filter((row) => row.deletedAt === null);
  return {
    clients: alive(clients), ads: alive(ads), sends: alive(sends), deals: alive(deals),
    templates: alive(templates).sort((a, b) => a.createdAt - b.createdAt), settings,
  };
}

export function DataProvider({ children, loading }: { children: ReactNode; loading: ReactNode }) {
  const raw = useLiveQuery(load);
  const data = useMemo<AppData | null>(() => {
    if (!raw) return null;
    const clientById = new Map(raw.clients.map((c) => [c.id, c]));
    const adById = new Map(raw.ads.map((a) => [a.id, a]));
    const activeAds = raw.ads.filter((a) => !a.archived && !(a.clientId && clientById.get(a.clientId)?.archived));
    const activeIds = new Set(activeAds.map((a) => a.id));
    return {
      ...raw, clientById, adById, activeAds,
      latest: latestSendByAd(raw.sends),
      activeSends: raw.sends.filter((s) => !s.archived && activeIds.has(s.adId)),
    };
  }, [raw]);
  return data ? <Context.Provider value={data}>{children}</Context.Provider> : loading;
}

export function useData(): AppData {
  const data = useContext(Context);
  if (!data) throw new Error('useData must be used inside DataProvider');
  return data;
}
