// The rules that keep data safe inside Claude: nothing made here is lost, nothing made elsewhere is overwritten.
import '../../src/claude/memory-db.ts';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createAd, createClient, createSend, prepareApp, purgeDeleted, softDelete, updateClient } from '../../src/lib/actions.ts';
import { canonical, Sync, TABLES, type Remote, type Row } from '../../src/claude/sync.ts';
import { db } from '../../src/lib/db.ts';
import { local } from '../../src/lib/local.ts';
import { updateSettings } from '../../src/lib/settings.ts';

/** A store shared by several "devices". `fail` makes every call fail with that code. */
class Store {
  data = new Map<string, Map<string, Row>>();
  watchers = new Set<[string, (rows: Map<string, Row>) => void, (code: string) => void]>();
  fail: string | null = null;
  delay = 0;
  writes = 0;
  rows = (name: string) => this.data.get(name) ?? this.data.set(name, new Map()).get(name)!;
  tell(name: string, rows = this.rows(name)) {
    // Like the real store: fields in another order, and the records cannot be changed.
    const view = new Map([...rows].map(([id, row]) => [id, Object.freeze(Object.fromEntries(Object.entries(row).reverse())) as Row]));
    for (const [watched, next] of this.watchers) if (watched === name) setTimeout(() => next(view), 1);
  }
  private async call() {
    await sleep(this.delay);
    if (this.fail) throw { code: this.fail };
  }
  remote: Remote = {
    watch: (name, next, failed) => {
      const entry: [string, (rows: Map<string, Row>) => void, (code: string) => void] = [name, next, failed];
      this.watchers.add(entry);
      if (this.fail) setTimeout(() => failed(this.fail!), 1);
      else this.tell(name);
      return () => void this.watchers.delete(entry);
    },
    read: async (name, id) => {
      await this.call();
      return this.rows(name).get(id) ?? null;
    },
    write: async (name, row) => {
      await this.call();
      this.writes += 1;
      this.rows(name).set(row.id, JSON.parse(JSON.stringify(row)));
      this.tell(name);
    },
    remove: async (name, id) => {
      await this.call();
      this.rows(name).delete(id);
      this.tell(name);
    },
  };
}

let store: Store;
let sync: Sync;
const idle = async (ms = 1000) => {
  const end = Date.now() + ms;
  await sleep(40);
  while (sync.getState().unsaved && Date.now() < end) await sleep(10);
  await sleep(20);
};
/** Like opening the page again: the memory is empty, only the store and what this browser kept are left. */
async function open() {
  sync?.stop();
  await sleep(5);
  await db.transaction('rw', db.tables, () => Promise.all(db.tables.map((table) => table.clear())));
  sync = new Sync(store.remote, () => 30);
  await sync.load();
  await prepareApp();
  sync.start();
  await idle();
}
const luna = { brand: 'لونا', instagram: 'luna', whatsapp: '970599123456', notes: '', logoId: null };

beforeEach(async () => {
  for (const key of local.keys('')) local.remove(key);
  store = new Store();
  await open();
});

test('canonical ignores the order of fields and missing values', () => {
  assert.equal(canonical({ b: 1, a: [{ d: null, c: 'x' }], z: undefined }), canonical({ a: [{ c: 'x', d: null }], b: 1 }));
  assert.notEqual(canonical({ a: 1 }), canonical({ a: '1' }));
});

test('the first start saves the starter templates once, and a second start adds nothing', async () => {
  assert.equal(store.rows('templates').size, 3);
  assert.equal(store.rows('settings').size, 1);
  const { writes } = store;
  await open();
  assert.equal(store.writes, writes);
  assert.equal(await db.templates.count(), 3);
});

test('everything survives closing the page', async () => {
  const clientId = await createClient(luna);
  const adId = await createAd({ clientId, title: '', product: 'فستان', kind: 'free', madeAt: 1, cost: null, notes: 'x\ny', videoId: null, coverId: null, imageIds: [] });
  await createSend({ clientId, adId, channel: 'whatsapp', message: 'مرحبا 👋🏽', plannedAt: null });
  await updateSettings({ followUpDays: 5 });
  await idle();
  const before = await Promise.all(TABLES.map((name) => db.table(name).toArray()));
  await open();
  assert.deepEqual(await Promise.all(TABLES.map((name) => db.table(name).toArray())), before);
  assert.equal((await db.settings.get('main'))?.followUpDays, 5);
});

test('fast edits all arrive, one at a time for each record', async () => {
  const id = await createClient(luna);
  store.delay = 15;
  for (let i = 0; i < 20; i++) {
    await updateClient(id, { notes: `note ${i}` });
    await sleep(4);
  }
  await idle(3000);
  assert.equal(store.rows('clients').get(id)?.notes, 'note 19');
  assert.equal((await db.clients.get(id))?.notes, 'note 19');
});

test('no connection: the change waits, is announced, and is saved later', async () => {
  store.fail = 'unavailable';
  const id = await createClient(luna);
  await sleep(80);
  assert.deepEqual(sync.getState(), { unsaved: 1, problem: 'waiting' });
  assert.equal(store.rows('clients').size, 0);
  store.fail = null;
  await idle();
  assert.deepEqual(sync.getState(), { unsaved: 0, problem: null });
  assert.equal(store.rows('clients').get(id)?.brand, 'لونا');
  assert.equal(local.keys('unsaved:').length, 0);
});

test('closed before the change was saved: it is sent at the next start', async () => {
  const id = await createClient(luna);
  await idle();
  store.fail = 'unavailable';
  await updateClient(id, { notes: 'last words' });
  const second = await createClient({ ...luna, brand: 'زهرة', instagram: 'zahra' });
  await sleep(60);
  sync.stop();
  store.fail = null;
  await open();
  assert.equal(store.rows('clients').get(id)?.notes, 'last words');
  assert.equal(store.rows('clients').get(second)?.brand, 'زهرة');
  assert.equal(local.keys('unsaved:').length, 0);
});

test('an old unsaved copy does not replace a newer change from another device', async () => {
  const id = await createClient(luna);
  await idle();
  const old = { ...(await db.clients.get(id))!, notes: 'old' };
  store.rows('clients').set(id, { ...old, notes: 'newer', updatedAt: old.updatedAt + 1000 } as unknown as Row);
  local.set(`unsaved:clients/${id}`, JSON.stringify(old));
  await open();
  assert.equal((await db.clients.get(id))?.notes, 'newer');
  assert.equal(store.rows('clients').get(id)?.notes, 'newer');
});

test('an unread store is never written to', async () => {
  const id = await createClient(luna);
  await idle();
  const { writes } = store;
  sync.stop();
  store.fail = 'unavailable';
  await db.clients.clear();
  const offline = new Sync(store.remote, () => 30);
  await assert.rejects(offline.load());
  offline.stop();
  store.fail = null;
  assert.equal(store.writes, writes);
  assert.ok(store.rows('clients').has(id));
  await open();
  assert.equal(await db.clients.count(), 1);
});

test('another device: changes, new records and deletions show up here', async () => {
  const id = await createClient(luna);
  await idle();
  const row = store.rows('clients').get(id)!;
  store.rows('clients').set('from-pc', { ...row, id: 'from-pc', brand: 'سما' });
  store.rows('clients').set(id, { ...row, notes: 'from the computer' });
  store.tell('clients');
  await sleep(60);
  assert.equal((await db.clients.get('from-pc'))?.brand, 'سما');
  assert.equal((await db.clients.get(id))?.notes, 'from the computer');
  store.rows('clients').delete('from-pc');
  store.tell('clients');
  await sleep(60);
  assert.equal(await db.clients.get('from-pc'), undefined);
});

test('a late, older view neither brings back old text nor deletes a new record', async () => {
  const id = await createClient(luna);
  await idle();
  const old = new Map(store.rows('clients'));
  await updateClient(id, { notes: 'new' });
  const second = await createClient({ ...luna, brand: 'زهرة', instagram: 'zahra' });
  await idle();
  store.tell('clients', old);
  await sleep(80);
  assert.equal((await db.clients.get(id))?.notes, 'new');
  assert.ok(await db.clients.get(second));
  assert.equal(store.rows('clients').size, 2);
});

test('a change made here wins over an old view that arrives while it is being sent', async () => {
  const id = await createClient(luna);
  await idle();
  store.delay = 30;
  await updateClient(id, { notes: 'mine' });
  store.tell('clients');
  await idle();
  assert.equal(store.rows('clients').get(id)?.notes, 'mine');
  assert.equal((await db.clients.get(id))?.notes, 'mine');
});

test('deleting: undo brings everything back, deleting for good empties the store', async () => {
  const id = await createClient(luna);
  await idle();
  const undo = await softDelete('clients', id);
  await idle();
  assert.ok(store.rows('clients').get(id)?.deletedAt);
  await undo();
  await idle();
  assert.equal(store.rows('clients').get(id)?.deletedAt, null);
  await softDelete('clients', id);
  await purgeDeleted(Date.now());
  await idle();
  assert.equal(store.rows('clients').size, 0);
  await open();
  assert.equal(await db.clients.count(), 0);
});

test('a full or closed store is announced and the change is kept in this browser', async () => {
  store.fail = 'quota_exceeded';
  await createClient(luna);
  await sleep(40);
  assert.equal(sync.getState().problem, 'full');
  store.fail = 'revoked';
  await sleep(60);
  assert.equal(sync.getState().problem, 'closed');
  assert.equal(local.keys('unsaved:clients/').length, 1);
  store.fail = null;
});

test('many records at once all arrive', async () => {
  for (let i = 0; i < 150; i++) await createClient({ ...luna, brand: `b${i}`, instagram: `b${i}` });
  await idle(5000);
  assert.equal(store.rows('clients').size, 150);
  await open();
  assert.equal(await db.clients.count(), 150);
});
