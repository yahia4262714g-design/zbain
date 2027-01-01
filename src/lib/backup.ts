import { db, newId } from './db.ts';
import { putMedia, readMedia } from './media.ts';
import { IN_CLAUDE } from './platform.ts';
import { getSettings, updateSettings } from './settings.ts';
import type { Ad, Client, Deal, Media, SendRecord, Settings, Template } from './types.ts';
import { readEntry, readZip, writeZip, type ZipInput } from './zip.ts';

const APP = 'al-omala';
const FORMAT = 1;
/** Videos are split into files of about this size so Safari never has to hold everything at once. */
const BATCH_BYTES = 80 * 1024 * 1024;

type MediaInfo = Media & { path: string };

interface Manifest {
  app: string;
  format: number;
  backupId: string;
  createdAt: number;
  part: number;
  parts: number;
  media: MediaInfo[];
}

interface DataFile {
  clients: Client[];
  ads: Ad[];
  sends: SendRecord[];
  deals: Deal[];
  templates: Template[];
  settings: Settings;
}

export interface BackupPart {
  index: number;
  label: string;
  size: number;
  build: () => Promise<File>;
}

const pathOf = (media: Media) => {
  const extension = media.type.includes('quicktime') ? 'mov' : (media.type.split('/')[1] ?? 'bin').split(';')[0];
  return `${media.kind}/${media.id}.${extension}`;
};

/** Group media so each group stays under the limit. A single larger video gets a group of its own. */
export function splitBatches<T extends { size: number }>(items: T[], limit = BATCH_BYTES): T[][] {
  const batches: T[][] = [];
  let size = 0;
  for (const item of items) {
    if (!batches.length || size + item.size > limit) {
      batches.push([]);
      size = 0;
    }
    batches[batches.length - 1].push(item);
    size += item.size;
  }
  return batches;
}

export async function planBackup(includeVideos: boolean): Promise<BackupPart[]> {
  const visible = <T extends { deletedAt: number | null }>(rows: T[]) => rows.filter((row) => !row.deletedAt);
  const data: DataFile = {
    clients: visible(await db.clients.toArray()),
    ads: visible(await db.ads.toArray()),
    sends: visible(await db.sends.toArray()),
    deals: visible(await db.deals.toArray()),
    templates: visible(await db.templates.toArray()),
    settings: await getSettings(),
  };

  const pictures: MediaInfo[] = [];
  const videos: MediaInfo[] = [];
  await db.media.each((info) => {
    (info.kind === 'video' ? videos : pictures).push({ ...info, path: pathOf(info) });
  });

  const groups = [pictures, ...(includeVideos ? splitBatches(videos) : [])];
  const backupId = newId();
  const createdAt = Date.now();
  const day = new Date(createdAt).toISOString().slice(0, 10);

  return groups.map((group, i) => ({
    index: i,
    label: i === 0 ? 'البيانات والصور' : groups.length === 2 ? 'الفيديوهات' : `الفيديوهات ${i} من ${groups.length - 1}`,
    size: group.reduce((sum, m) => sum + m.size, 0),
    build: async () => {
      const manifest: Manifest = {
        app: APP, format: FORMAT, backupId, createdAt, part: i + 1, parts: groups.length, media: group,
      };
      const inputs: ZipInput[] = [{ path: 'manifest.json', data: new Blob([JSON.stringify(manifest)]) }];
      if (i === 0) inputs.push({ path: 'data.json', data: new Blob([JSON.stringify(data)]) });
      for (const info of group) {
        const blob = await readMedia(info.id);
        if (blob) inputs.push({ path: info.path, data: blob });
      }
      const name = groups.length === 1 ? `al-omala-${day}.zip` : `al-omala-${day}-${i + 1}of${groups.length}.zip`;
      return new File([await writeZip(inputs)], name, { type: 'application/zip' });
    },
  }));
}

export const markBackedUp = () => updateSettings({ lastBackupAt: Date.now(), backupSnoozedUntil: null });

export interface RestoreResult {
  clients: number;
  ads: number;
  files: number;
  /** Videos the restored ads need but that were not in the chosen files. */
  missingVideos: number;
}

export type RestoreErrorCode = 'not-backup' | 'newer' | 'broken';

export class RestoreError extends Error {
  code: RestoreErrorCode;
  constructor(code: RestoreErrorCode) {
    super(code);
    this.code = code;
  }
}

const json = async <T>(file: Blob, entries: Awaited<ReturnType<typeof readZip>>, path: string): Promise<T | null> => {
  const entry = entries.find((e) => e.path === path);
  return entry ? (JSON.parse(new TextDecoder().decode(await readEntry(file, entry))) as T) : null;
};

/**
 * Merge a backup into the app. Nothing is deleted: when a record exists in both places,
 * the one changed last wins. Running it twice gives the same result.
 */
export async function restoreBackup(files: File[], onProgress?: (done: number, total: number) => void): Promise<RestoreResult> {
  const opened: { file: File; entries: Awaited<ReturnType<typeof readZip>>; manifest: Manifest }[] = [];
  // Check every file first, so a wrong file stops the restore before anything changes.
  for (const file of files) {
    let entries: Awaited<ReturnType<typeof readZip>>;
    let manifest: Manifest | null;
    try {
      entries = await readZip(file);
      manifest = await json<Manifest>(file, entries, 'manifest.json');
    } catch {
      throw new RestoreError('not-backup');
    }
    if (manifest?.app !== APP) throw new RestoreError('not-backup');
    if (manifest.format > FORMAT) throw new RestoreError('newer');
    opened.push({ file, entries, manifest });
  }

  const result: RestoreResult = { clients: 0, ads: 0, files: 0, missingVideos: 0 };
  const total = opened.reduce((sum, o) => sum + o.manifest.media.length, 0);
  let done = 0;

  try {
    for (const { file, entries } of opened) {
      const data = await json<DataFile>(file, entries, 'data.json');
      if (!data) continue;
      await db.transaction('rw', [db.clients, db.ads, db.sends, db.deals, db.templates, db.settings], async () => {
        const wasEmpty = (await db.clients.count()) === 0 && (await db.ads.count()) === 0;
        for (const kind of ['clients', 'ads', 'sends', 'deals', 'templates'] as const) {
          const table = db[kind] as unknown as typeof db.clients;
          const rows = data[kind] as unknown as Client[];
          const current = await table.bulkGet(rows.map((row) => row.id));
          const wanted = rows.filter((row, i) => {
            const mine = current[i];
            return !mine || mine.deletedAt !== null || row.updatedAt > mine.updatedAt;
          });
          await table.bulkPut(wanted);
        }
        // On a fresh phone also bring back the settings, and drop the starter templates that came with it.
        if (wasEmpty) {
          await db.settings.put({ ...(await getSettings()), ...data.settings, id: 'main' });
          const mine = new Set(data.templates.map((t) => t.id));
          const extra = (await db.templates.toArray()).filter((t) => !mine.has(t.id) && t.createdAt === t.updatedAt);
          if (data.templates.length) await db.templates.bulkDelete(extra.map((t) => t.id));
        }
      });
      result.clients += data.clients.length;
      result.ads += data.ads.length;
    }

    for (const { file, entries, manifest } of opened) {
      for (const info of manifest.media) {
        // Inside Claude videos stay in Photos, so only the pictures come back.
        const entry = IN_CLAUDE && info.kind === 'video' ? undefined : entries.find((e) => e.path === info.path);
        if (entry && !(await db.media.get(info.id))) {
          const { path: _path, asset: _asset, ...record } = info;
          await putMedia(record, new Blob([await readEntry(file, entry)], { type: info.type }));
        }
        if (entry) result.files += 1;
        onProgress?.(++done, total);
      }
    }
  } catch (error) {
    if ((error as Error)?.message === 'broken-zip') throw new RestoreError('broken');
    throw error;
  }

  if (IN_CLAUDE) return result;
  const stored = new Set((await db.media.toCollection().primaryKeys()) as string[]);
  for (const ad of await db.ads.toArray()) if (ad.videoId && !stored.has(ad.videoId)) result.missingVideos += 1;
  return result;
}
