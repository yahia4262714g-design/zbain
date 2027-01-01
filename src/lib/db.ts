import Dexie, { type EntityTable } from 'dexie';
import type { Ad, Client, Deal, Media, SendRecord, Settings, StoredFile, Template } from './types.ts';

/**
 * Migration rule: never edit or remove a version that was already published.
 * To change the structure add `this.version(n + 1).stores(...).upgrade(...)` below the last one,
 * so that data already on the phone is upgraded in place and never deleted.
 */
class AppDB extends Dexie {
  clients!: EntityTable<Client, 'id'>;
  ads!: EntityTable<Ad, 'id'>;
  sends!: EntityTable<SendRecord, 'id'>;
  deals!: EntityTable<Deal, 'id'>;
  templates!: EntityTable<Template, 'id'>;
  media!: EntityTable<Media, 'id'>;
  files!: EntityTable<StoredFile, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor() {
    super('al-omala');
    this.version(1).stores({
      clients: 'id, instagram, updatedAt',
      ads: 'id, clientId, updatedAt',
      sends: 'id, clientId, adId, status, updatedAt',
      deals: 'id, clientId, updatedAt',
      templates: 'id, kind',
      media: 'id, kind',
      files: 'id',
      settings: 'id',
    });
  }
}

export const db = new AppDB();

export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
