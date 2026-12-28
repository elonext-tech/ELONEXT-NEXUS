/** Armazenamento do aparelho por trás de uma forma pequena: IndexedDB no navegador e no computador, memória nos testes. */
export interface Kv { all(): Promise<Array<[string, unknown]>>; set(entries: Array<[string, unknown]>, remove?: string[]): Promise<void>; clear(): Promise<void> }
export function memoryKv(): Kv { const m = new Map<string, string>(); return { all: async () => [...m].map(([k, v]) => [k, JSON.parse(v)]), set: async (e, r = []) => { for (const [k, v] of e) m.set(k, JSON.stringify(v)); for (const k of r) m.delete(k); }, clear: async () => m.clear() }; }
export async function browserKv(name: string): Promise<Kv> {
  const done = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const open = indexedDB.open('nexus-' + name, 1); open.onupgradeneeded = () => open.result.createObjectStore('kv'); const db = await done(open);
  const write = (f: (s: IDBObjectStore) => void): Promise<void> => new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); f(t.objectStore('kv')); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
  return {
    async all() { const s = db.transaction('kv').objectStore('kv'), [k, v] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]); return k.map((x, i) => [String(x), v[i]]); },
    set: (e, r = []) => write((s) => { for (const [k, v] of e) s.put(v, k); for (const k of r) s.delete(k); }), clear: () => write((s) => s.clear()),
  };
}
