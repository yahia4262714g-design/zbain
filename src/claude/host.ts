import { db as local } from '../lib/db.ts';
import type { Cloud } from '../lib/cloud.ts';
import type { Remote, Row } from './sync.ts';

// The parts of Claude's page interface that are used here.
interface Snapshot {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
interface Doc {
  get(): Promise<Snapshot>;
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
}
interface Collection {
  doc(id: string): Doc;
  onSnapshot(
    next: (snap: { docs: Snapshot[]; metadata: { fromCache: boolean } }) => void,
    error: (error: { code: string }) => void,
  ): () => void;
}
interface Store {
  collection(path: string): Collection;
}
interface Assets {
  upload(blob: Blob, options?: { type?: string }): Promise<{ id: string }>;
  delete(id: string): Promise<unknown>;
  list(): Promise<{ usage: { bytes: number; maxBytes: number } }>;
}
interface Downloads {
  save(request: { filename: string; data: Blob }): Promise<unknown>;
}
interface Hot {
  data?: HotData;
  ready?: (start: (data: HotData) => void) => void;
  snapshot?: (take: () => HotData) => void;
}
export interface HotData {
  path?: string;
}
interface Host {
  use(name: 'db'): Promise<Store | null>;
  use(name: 'assets'): Promise<Assets | null>;
  use(name: 'downloads'): Promise<Downloads | null>;
  hot?: Hot;
}

export const host = (window as unknown as { claude?: Host }).claude;

/** Version of the record structure, saved with each record so a later version can upgrade older ones when reading. */
const VERSION = '_v';

const toRow = (snap: Snapshot): Row => {
  const { [VERSION]: _version, ...row } = snap.data() ?? {};
  return { ...row, id: snap.id };
};

export async function openRemote(): Promise<Remote | null> {
  const store = (await host?.use('db')) ?? null;
  return store && {
    watch: (collection, next, failed) =>
      store.collection(collection).onSnapshot(
        (snap) => {
          // Not confirmed by the store: it could be old or incomplete. The confirmed view follows by itself.
          if (!snap.metadata.fromCache) next(new Map(snap.docs.map((doc) => [doc.id, toRow(doc)])));
        },
        (error) => failed(error.code),
      ),
    read: async (collection, id) => {
      const snap = await store.collection(collection).doc(id).get();
      return snap.exists ? toRow(snap) : null;
    },
    write: async (collection, row) => store.collection(collection).doc(row.id).set({ ...row, [VERSION]: local.verno }),
    remove: async (collection, id) => store.collection(collection).doc(id).delete(),
  };
}

const TYPES = /^image\/(jpeg|png|gif|webp)$/;

/** Pictures and saved files. Each part answers clearly when this view does not have it. */
export async function openCloud(): Promise<Cloud> {
  const [assets, downloads] = await Promise.all([host?.use('assets'), host?.use('downloads')]);
  return {
    url: (asset) => `/_blob/${asset}`,
    async upload(blob) {
      if (!assets) throw new Error('assets are not available');
      const type = TYPES.test(blob.type) ? blob.type : 'image/jpeg';
      const send = () => assets.upload(blob, { type });
      try {
        return (await send()).id;
      } catch (error) {
        const { code } = error as { code?: string };
        if (code === 'quota_or_state') throw new DOMException('pictures are full', 'QuotaExceededError');
        if (code !== 'store_unavailable') throw error;
        await new Promise((done) => setTimeout(done, 1500));
        return (await send()).id;
      }
    },
    remove: (asset) => void assets?.delete(asset).catch((error: unknown) => console.error(error)),
    usage: async () => (await assets?.list())?.usage ?? null,
    async save(file) {
      if (!downloads) return 'blocked';
      try {
        await downloads.save({ filename: file.name, data: file });
        return 'shared';
      } catch (error) {
        console.error(error);
        return (error as { code?: string }).code === 'declined' ? 'cancelled' : 'blocked';
      }
    },
  };
}
