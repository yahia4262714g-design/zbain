/** localStorage that never throws. Some browsers refuse it inside another page or in private tabs. */
const memory = new Map<string, string>();

export const local = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
  remove(key: string) {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      /* Nothing was stored. */
    }
  },
  keys(prefix: string): string[] {
    const keys = new Set(memory.keys());
    try {
      for (let i = 0; i < localStorage.length; i++) keys.add(localStorage.key(i)!);
    } catch {
      /* Only what is in memory. */
    }
    return [...keys].filter((key) => key.startsWith(prefix));
  },
};
