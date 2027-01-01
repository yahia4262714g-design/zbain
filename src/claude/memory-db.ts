import Dexie from 'dexie';
import { IDBKeyRange, indexedDB } from 'fake-indexeddb';

/**
 * Inside Claude the phone may clear or refuse the browser database at any time, so it is not trusted here.
 * The screens read a copy in memory that is filled from the private store at every start (see sync.ts).
 * This file must be imported before lib/db.ts.
 */
// Changed in place: Dexie keeps using this same object inside.
Object.assign(Dexie.dependencies, { indexedDB, IDBKeyRange });

// Safari has no fast way to queue a task, and setTimeout waits at least 4 ms. The database needs one per row.
if (typeof globalThis.setImmediate !== 'function') {
  const queue: (() => void)[] = [];
  const channel = new MessageChannel();
  channel.port1.onmessage = () => queue.shift()?.();
  (globalThis as { setImmediate: unknown }).setImmediate = (task: () => void) => {
    queue.push(task);
    channel.port2.postMessage(0);
  };
}
