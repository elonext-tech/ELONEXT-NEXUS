import { NexusError, type Change, type SyncItem, type SyncResult } from '@nexus/sdk-js';
import { fact, recall } from '@nexus/core';
import type { Kv } from './kv.ts';
/** Memória pessoal: grava primeiro no aparelho e sincroniza depois. Em conflito, as duas versões ficam. */
export type Collection = 'preference' | 'note' | 'task' | 'event' | 'conversation';
export interface Item { collection: Collection; id: string; data: Record<string, any>; rev: number; deleted: boolean; dirty: number; /** Recusado pela central: fica só neste aparelho. */ local?: boolean; updated: number }
export interface Outcome { state: 'ok' | 'offline' | 'signed-out' | 'error'; conflicts: number; rejected: Array<{ id: string; reason: string }>; message?: string }
type Remote = { sync(since: number, changes?: Change[]): Promise<SyncResult> };
const key = (c: string, id: string): string => c + '/' + id;

export class Store {
  private items = new Map<string, Item>(); private since = 0; private running: Promise<Outcome> | null = null; private listeners = new Set<() => void>(); private kv: Kv; private remote: Remote;
  private constructor(kv: Kv, remote: Remote) { this.kv = kv; this.remote = remote; }
  static async open(kv: Kv, remote: Remote): Promise<Store> { const s = new Store(kv, remote); for (const [k, v] of await kv.all()) if (k === '#since') s.since = v as number; else s.items.set(k, v as Item); return s; }
  onChange(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }
  private async save(items: Item[], since = this.since): Promise<void> { this.since = since; for (const i of items) this.items.set(key(i.collection, i.id), i); await this.kv.set([...items.map((i): [string, unknown] => [key(i.collection, i.id), i]), ['#since', since]]); for (const f of this.listeners) f(); }

  get(c: Collection, id: string): Item | undefined { const i = this.items.get(key(c, id)); return i?.deleted ? undefined : i; }
  list = (c: Collection): Item[] => [...this.items.values()].filter((i) => i.collection === c && !i.deleted).sort((a, b) => b.updated - a.updated);
  get pending(): number { return [...this.items.values()].filter((i) => i.dirty && !i.local).length; }
  /** {@code local}: nunca sai do aparelho. */
  async put(collection: Collection, data: Record<string, any>, id: string = crypto.randomUUID(), local = false): Promise<string> { const old = this.items.get(key(collection, id)); await this.save([{ collection, id, data, rev: old?.rev ?? 0, deleted: false, dirty: (old?.dirty ?? 0) + 1, ...(local ? { local } : {}), updated: Date.now() }]); return id; }
  /** Guarda pela conversa. O mesmo assunto ("meu nome é…") corrige o que já existia em vez de criar outro. */
  async keep(data: { text: string; about?: string }): Promise<'new' | 'changed'> { const old = data.about ? this.list('note').find((i) => (i.data.about ?? fact(String(i.data.text ?? ''))?.about) === data.about) : undefined; await this.put('note', { ...old?.data, ...data }, old?.id); return old ? 'changed' : 'new'; }
  /** Procura no que a pessoa guardou, sem rede. O mais certo vem primeiro. */
  find(query: string): Item[] { return recall(query, [...this.items.values()].filter((i) => !i.deleted && ['note', 'task', 'event', 'preference'].includes(i.collection) && i.data.text).sort((a, b) => b.updated - a.updated).map((i) => ({ id: key(i.collection, i.id), text: String(i.data.text), i }))).map((x) => x.i); }
  async remove(collection: Collection, id: string): Promise<void> { const old = this.items.get(key(collection, id)); if (old) await this.save([{ ...old, data: {}, deleted: true, dirty: old.dirty + 1, updated: Date.now() }]); }
  async clear(): Promise<void> { this.items.clear(); this.since = 0; await this.kv.clear(); for (const f of this.listeners) f(); }

  /** A conta deste aparelho mudou: o que já estava enviado volta da central; o que ainda não saiu fica e vai para a conta atual. */
  async adopt(): Promise<void> { const gone = [...this.items].filter(([, i]) => !i.dirty).map(([k]) => k); for (const k of gone) this.items.delete(k); this.since = 0; await this.kv.set([['#since', 0]], gone); for (const f of this.listeners) f(); }

  /** Uma sincronização por vez; chamadas simultâneas esperam a mesma. */
  sync(): Promise<Outcome> { return (this.running ??= this.run().finally(() => { this.running = null; })); }
  private async run(): Promise<Outcome> {
    const out: Outcome = { state: 'ok', conflicts: 0, rejected: [] };
    try {
      for (let round = 0; round < 60; round++) {
        const sent = [...this.items.values()].filter((i) => i.dirty && !i.local).slice(0, 100), r = await this.remote.sync(this.since, sent.map((i) => ({ collection: i.collection, id: i.id, base_rev: i.rev, ...(i.deleted ? { deleted: true } : { data: i.data }) })));
        const next = new Map<string, Item>(), refused = new Set(r.rejected.map((x) => x.id)), lost = new Map(r.conflicts.map((c) => [key(c.collection, c.id), c]));
        const take = (s: SyncItem): Item => ({ collection: s.collection as Collection, id: s.id, data: s.data ?? {}, rev: s.rev, deleted: s.deleted, dirty: 0, updated: s.updated_at * 1000 });
        for (const s of sent) {
          const k = key(s.collection, s.id), current = this.items.get(k)!, changedMeanwhile = current.dirty !== s.dirty, server = lost.get(k);
          if (refused.has(s.id)) next.set(k, { ...current, local: !changedMeanwhile });
          else if (server) {
            out.conflicts++; next.set(k, take(server));
            // Preferência: vale a do servidor. O resto: a versão daqui continua como cópia nova.
            if (s.collection !== 'preference' && !current.deleted && JSON.stringify(current.data) !== JSON.stringify(server.data)) { const id = crypto.randomUUID(); next.set(key(s.collection, id), { ...current, id, rev: 0, dirty: 1 }); }
          } else if (!changedMeanwhile) next.set(k, { ...current, dirty: 0 });
        }
        for (const s of r.items) { const k = key(s.collection, s.id), current = next.get(k) ?? this.items.get(k); if (lost.has(k)) continue; next.set(k, current?.dirty && !current.local ? { ...current, rev: sent.some((x) => key(x.collection, x.id) === k) ? s.rev : current.rev } : take(s)); }
        out.rejected.push(...r.rejected); await this.save([...next.values()], r.rev);
        if (!r.more && sent.length < 100) break;
      }
    } catch (x) { if (!(x instanceof NexusError)) throw x; out.state = x.code === 'offline' ? 'offline' : x.code === 'unauthorized' ? 'signed-out' : 'error'; out.message = x.message; }
    return out;
  }
}
export const agenda = (s: Store, from: number): Item[] => s.list('event').filter((e) => e.data.at >= from).sort((a, b) => a.data.at - b.data.at);
export const openTasks = (s: Store): Item[] => s.list('task').filter((t) => !t.data.done);
