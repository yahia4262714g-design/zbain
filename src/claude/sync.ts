import { liveQuery, type Table } from 'dexie';
import { db } from '../lib/db.ts';
import { local } from '../lib/local.ts';

export type Row = Record<string, unknown> & { id: string };

/** The private store, reduced to what the app needs. Every call rejects with `{ code }`. */
export interface Remote {
  /** Calls `next` with everything in the collection, but only when the store confirmed it, and again after each change. */
  watch(collection: string, next: (rows: Map<string, Row>) => void, failed: (code: string) => void): () => void;
  read(collection: string, id: string): Promise<Row | null>;
  write(collection: string, row: Row): Promise<void>;
  remove(collection: string, id: string): Promise<void>;
}

/** `waiting`: no connection, trying again. `full`: no space. `refused`: a record was not accepted. `closed`: reopen the page. */
export type Problem = 'waiting' | 'full' | 'refused' | 'closed';
export interface SyncState {
  unsaved: number;
  problem: Problem | null;
}

export const TABLES = ['clients', 'ads', 'sends', 'deals', 'templates', 'media', 'settings'] as const;
type Name = (typeof TABLES)[number];

const OUTBOX = 'unsaved:';
const AT_ONCE = 4;
const CLOSED = new Set(['revoked', 'not_granted', 'capability_disabled', 'capability_removed']);

/** The store may return fields in another order, so two records are compared with sorted fields. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item ?? null)).join()}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  const fields = Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${fields.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join()}}`;
}

const table = (name: Name) => db[name] as unknown as Table<Row, string>;
const keyOf = (name: Name, id: string) => `${name}/${id}`;
const split = (key: string) => {
  const at = key.indexOf('/');
  return [key.slice(0, at) as Name, key.slice(at + 1)] as const;
};

/**
 * Keeps the copy in memory and the private store equal, in both directions.
 *
 * `known` holds each record as the store last confirmed it. A record that differs from `known` was changed
 * here and still has to be sent. That one rule decides everything: a change made here is never overwritten
 * by the store, and a record that did not change here takes what the store says.
 */
export class Sync {
  private remote: Remote;
  private wait: (attempt: number) => number;
  private known = new Map<string, string>();
  private dirty = new Set<string>();
  private sending = new Set<string>();
  private sentAt = new Map<string, number>();
  private attempts = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private stops: (() => void)[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  private inbox = new Map<Name, Promise<void>>();
  private listeners = new Set<() => void>();
  private state: SyncState = { unsaved: 0, problem: null };

  constructor(remote: Remote, wait = (attempt: number) => Math.min(30_000, 1000 * 2 ** attempt)) {
    this.remote = remote;
    this.wait = wait;
  }

  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private report(problem: Problem | null = this.state.problem) {
    const unsaved = new Set([...this.dirty, ...this.sending]).size;
    if (unsaved === this.state.unsaved && problem === this.state.problem) return;
    this.state = { unsaved, problem };
    this.listeners.forEach((listener) => listener());
  }

  /** One at a time: comparing with `known` is only right while nothing else moves it. */
  private alone<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch((error: unknown) => console.error(error));
    return result;
  }

  /** Resolves once every record is here. Nothing is ever written before that, so an unread store is never overwritten. */
  async load(): Promise<void> {
    await Promise.all(TABLES.map((name) => new Promise<void>((done, fail) => this.watch(name, done, fail))));
    await this.replay();
  }

  private watch(name: Name, loaded: () => void, failed: (error: { code: string }) => void) {
    let first = true;
    const index = TABLES.indexOf(name);
    this.stops[index] = this.remote.watch(
      name,
      (rows) => {
        // In the order they came, so an older view never lands on top of a newer one.
        const turn = (this.inbox.get(name) ?? Promise.resolve()).then(() => this.receive(name, rows));
        this.inbox.set(name, turn.catch((error: unknown) => console.error(error)));
        void turn.then(() => {
          first = false;
          loaded();
        }, () => failed({ code: 'unavailable' }));
      },
      (code) => {
        if (CLOSED.has(code)) this.report('closed');
        if (first) failed({ code });
        else if (!CLOSED.has(code)) setTimeout(() => this.watch(name, () => undefined, () => undefined), this.wait(3));
      },
    );
  }

  /** Start sending what changes from now on. */
  start() {
    for (const name of TABLES) {
      const changes = liveQuery(() => table(name).toArray()).subscribe({
        next: () => void this.collect(name),
        error: (error: unknown) => console.error(error),
      });
      this.stops.push(() => changes.unsubscribe());
    }
  }

  stop() {
    clearTimeout(this.retry);
    this.stops.forEach((stop) => stop());
    this.stops = [];
  }

  /** Try again right away, for example when the connection or the app comes back. */
  kick = () => {
    if (!this.dirty.size) return;
    clearTimeout(this.retry);
    this.retry = undefined;
    this.pump();
  };

  // ---------- From the store ----------

  private async receive(name: Name, rows: Map<string, Row>) {
    const changed = new Map<string, Row | null>();
    for (const [id, row] of rows) if (this.known.get(keyOf(name, id)) !== canonical(row)) changed.set(id, row);
    for (const key of this.known.keys()) {
      const [owner, id] = split(key);
      if (owner === name && !rows.has(id)) changed.set(id, null);
    }
    const before = new Map([...changed.keys()].map((id) => [id, this.known.get(keyOf(name, id))]));
    for (const id of changed.keys()) {
      const key = keyOf(name, id);
      // This view may be older than a record sent a moment ago, and removing is final: ask for the record itself.
      const recent = Date.now() - (this.sentAt.get(key) ?? 0) < 60_000;
      if (this.sending.has(key)) changed.delete(id);
      else if (recent || changed.get(id) === null) {
        const fresh = await this.remote.read(name, id).catch(() => undefined);
        if (fresh === undefined) changed.delete(id);
        else changed.set(id, fresh);
      }
    }
    if (!changed.size) return;

    await this.alone(async () => {
      const confirmed: [string, string | undefined][] = [];
      await db.transaction('rw', table(name), async () => {
        const mine = await table(name).bulkGet([...changed.keys()]);
        const puts: Row[] = [];
        const removals: string[] = [];
        [...changed].forEach(([id, row], i) => {
          const key = keyOf(name, id);
          // Sent from here while this view was being read: that one is newer.
          if (this.sending.has(key) || this.known.get(key) !== before.get(id)) return;
          const current = mine[i];
          const untouched = (current && canonical(current)) === this.known.get(key);
          confirmed.push([key, row ? canonical(row) : undefined]);
          if (!untouched) return;
          if (row) puts.push(structuredClone(row));
          else removals.push(id);
        });
        await table(name).bulkPut(puts);
        await table(name).bulkDelete(removals);
      });
      for (const [key, text] of confirmed) {
        if (text === undefined) this.known.delete(key);
        else this.known.set(key, text);
      }
    });
  }

  // ---------- To the store ----------

  private collect(name: Name) {
    return this.alone(async () => {
      const rows = new Map((await table(name).toArray()).map((row) => [keyOf(name, row.id), row]));
      for (const [key, row] of rows) {
        if (this.known.get(key) === canonical(row)) continue;
        this.dirty.add(key);
        local.set(OUTBOX + key, JSON.stringify(row));
      }
      for (const key of this.known.keys()) if (split(key)[0] === name && !rows.has(key)) this.dirty.add(key);
      this.report();
      if (!this.retry) this.pump();
    });
  }

  private pump() {
    for (const key of this.dirty) {
      if (this.sending.size >= AT_ONCE) return;
      if (this.sending.has(key)) continue;
      this.dirty.delete(key);
      this.sending.add(key);
      void this.send(key);
    }
  }

  private async send(key: string) {
    const [name, id] = split(key);
    try {
      const row = await table(name).get(id);
      const text = row && canonical(row);
      if (text !== this.known.get(key)) {
        if (row) await this.remote.write(name, row);
        else await this.remote.remove(name, id);
        this.sentAt.set(key, Date.now());
        if (text === undefined) this.known.delete(key);
        else this.known.set(key, text);
      }
      this.sending.delete(key);
      this.attempts = 0;
      const now = await table(name).get(id);
      if ((now && canonical(now)) !== this.known.get(key)) this.dirty.add(key);
      else if (!this.dirty.has(key)) local.remove(OUTBOX + key);
      const left = this.dirty.size + this.sending.size;
      this.report(left && this.state.problem !== 'waiting' ? this.state.problem : null);
      if (!this.retry) this.pump();
    } catch (error) {
      this.sending.delete(key);
      this.failed(key, (error as { code?: string } | null)?.code ?? 'unavailable', error);
    }
  }

  private failed(key: string, code: string, error: unknown) {
    console.error(`save ${split(key)[0]}: ${code}`, error);
    // The record stays in this browser too (see replay), so it is not lost in any of these cases.
    if (CLOSED.has(code)) {
      this.dirty.add(key);
      return this.report('closed');
    }
    if (code === 'invalid_argument' || code === 'transform_error' || error instanceof TypeError) return this.report('refused');
    this.dirty.add(key);
    this.report(code === 'quota_exceeded' ? 'full' : 'waiting');
    this.retry ??= setTimeout(() => {
      this.retry = undefined;
      this.pump();
    }, this.wait(code === 'quota_exceeded' ? 5 : this.attempts++));
  }

  /** Changes that were made right before the page was closed and never reached the store. */
  private async replay() {
    for (const stored of local.keys(OUTBOX)) {
      const [name, id] = split(stored.slice(OUTBOX.length));
      try {
        const row = JSON.parse(local.get(stored) ?? 'null') as Row | null;
        if (!row || !TABLES.includes(name)) continue;
        const current = await table(name).get(id);
        const newer = !current || Number(row.updatedAt ?? 0) >= Number(current.updatedAt ?? 0);
        if (newer && (!current || canonical(current) !== canonical(row))) await table(name).put(row);
        else local.remove(stored);
      } catch (error) {
        console.error(error);
        local.remove(stored);
      }
    }
  }
}
