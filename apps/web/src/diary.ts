import { fold, normalize, occurrence, readWhen, recall, sayWhen, type Repeat } from '@nexus/core';
import { openTasks, type Item, type Store } from './store.ts';
/**
 * Agenda e lembretes deste aparelho. O que já tocou fica anotado só aqui: gravar isso no item faria dois aparelhos mudarem a mesma coisa ao mesmo tempo e
 * criaria cópias na sincronização.
 */
export interface Ring { id: string; text: string; at: number; /** Passou da hora enquanto o ELONEXT estava fechado. */ late: boolean }
type Rung = Record<string, number>;
const KEY = 'nexus-lembretes', HOUR = 3_600_000, MINE = 24 * HOUR, OTHERS = 10 * 60_000;
const load = (k: Storage): Rung => { try { const v = JSON.parse(k.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
export const next = (i: Item, after: number): number => occurrence(Number(i.data.at), i.data.repeat as Repeat | undefined, after);
/** Os próximos, com o que se repete já na vez certa. */
export const coming = (s: Store, from = Date.now()): Array<{ i: Item; at: number }> => s.list('event').filter((i) => Number.isFinite(i.data.at)).map((i) => ({ i, at: next(i, from - 1) })).filter((x) => x.at >= from).sort((a, b) => a.at - b.at);
const told = (i: Item, at: number, now: number): string => sayWhen(at, i.data.repeat as Repeat | undefined, now);

export class Diary {
  private s: Store; private k: Storage; constructor(s: Store, k: Storage = localStorage) { this.s = s; this.k = k; }
  /** Marca que nasceu aqui: se o ELONEXT estiver fechado na hora, este aparelho ainda avisa em até um dia. */
  async add(text: string, at: number, repeat?: Repeat, id?: string): Promise<string> { const old = id ? this.s.get('event', id)?.data ?? {} : {}, { repeat: _, ...rest } = old, x = await this.s.put('event', { ...rest, text, at, ...(repeat ? { repeat } : {}) }, id); this.k.setItem(KEY, JSON.stringify({ ...load(this.k), [x]: Date.now() })); return x; }
  /** O que deve tocar agora. Cada vez toca uma vez só; de um item que se repete, só a última que passou. */
  due(now = Date.now()): Ring[] {
    const rung = load(this.k), out: Ring[] = [], alive = this.s.list('event').filter((i) => Number.isFinite(i.data.at)); let changed = false;
    for (const i of alive) {
      const mine = rung[i.id], from = mine === undefined ? now - OTHERS : Math.max(mine, now - MINE); let at = next(i, from), last = 0; for (let n = 0; at > from && at <= now && n < 32; n++) { last = at; if (!i.data.repeat) break; at = next(i, at); }
      if (last) { out.push({ id: i.id, text: String(i.data.text ?? 'Lembrete'), at: last, late: now - last > 2 * 60_000 }); rung[i.id] = now; changed = true; }
    }
    for (const id of Object.keys(rung)) if (!alive.some((i) => i.id === id)) { delete rung[id]; changed = true; }
    if (changed) this.k.setItem(KEY, JSON.stringify(rung)); return out;
  }
  private like(words: string, list: Item[]): Item | undefined { return recall(words, list.map((i) => ({ id: i.id, text: String(i.data.text), i })))[0]?.i ?? list.find((i) => fold(String(i.data.text)).includes(fold(words))); }
  /** Cria com hora. Null: não há hora na frase, e o pedido segue como tarefa. */
  async remind(text: string, now = Date.now()): Promise<string | null> {
    const w = readWhen(text, now); if (!w) return null; const what = w.text || 'Lembrete'; await this.add(what, w.at, w.repeat); return `Lembrete marcado: ${what}, ${sayWhen(w.at, w.repeat, now)}.${w.guessed ? ' Você não disse a hora; para trocar, diga "muda o lembrete" com o assunto e a hora.' : ''}`;
  }
  /** Consulta e mudança pela conversa, sem rede e sem IA. Null: a frase é outra coisa. */
  async speak(q: string, now = Date.now()): Promise<string | null> {
    const n = normalize(q).replace(/[?.!]+$/, '').trim(); let m;
    const asked = n.match(/^(?:(?:me )?(?:mostra|mostre|diz|diga|fala|fale|le|leia|ve|veja) )?(?:qua(?:l|is) (?:e |sao )?)?(?:[ao]s? )?(?:meus? |minhas? )?(?:proxim[oa]s? )?(lembretes?|compromissos?|agenda|tarefas?)(?: (?:de |d[ao] |para |pra |n?esta )?(hoje|amanha|semana))?$/) ?? n.match(/^o que (?:e que )?(?:eu )?(tenho)(?: marcado| para fazer| na agenda)?(?: (?:para |pra |n?esta )?(hoje|amanha|semana))(?: na agenda)?$/);
    if (asked && (asked[2] || asked[1] !== 'tarefa' && asked[1] !== 'lembrete' && asked[1] !== 'compromisso')) {
      if (/^tarefa/.test(asked[1]!)) { const l = openTasks(this.s); return l.length ? `Você tem ${l.length === 1 ? 'uma tarefa' : l.length + ' tarefas'}:\n${l.slice(0, 10).map((i) => '- ' + i.data.text).join('\n')}` : 'Você não tem tarefa aberta.'; }
      const day = (d: number): number => { const x = new Date(now); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + d); return x.getTime(); }, [from, to, name] = asked[2] === 'hoje' ? [now, day(1), ' hoje'] : asked[2] === 'amanha' ? [day(1), day(2), ' amanhã'] : asked[2] === 'semana' ? [now, day(7), ' nos próximos 7 dias'] : [now, Infinity, ''];
      const l = coming(this.s, from).filter((x) => x.at < to), tasks = asked[1] === 'tenho' ? openTasks(this.s) : []; if (!l.length) return `Nada marcado${name}.${tasks.length ? ` Tarefas abertas: ${tasks.slice(0, 5).map((i) => i.data.text).join('; ')}.` : ''}`;
      return `Você tem${name}:\n${l.slice(0, 10).map(({ i, at }) => `- ${i.data.text}, ${told(i, at, now)}`).join('\n')}${tasks.length ? `\n\nTarefas abertas: ${tasks.slice(0, 5).map((i) => i.data.text).join('; ')}.` : ''}`;
    }
    if ((m = q.trim().replace(/[.!?]+$/, '').match(/^(?:mud[ae]r?|troc[ae]r?|troque|remarc[ae]r?|remarque|adi[ae]r?|pass[ae]r?|alter[ae]r?)\s+(?:[oa]\s+)?(?:meu\s+|minha\s+)?(?:lembrete|compromisso|evento|alarme)\s+(?:d[eoa]s?\s+)?(.{3,300})$/i))) {
      const said = m[1]!.replace(/\s+(?:para|pra)\s+(?=(?:[ao]s?\s|amanh|hoje|depois|dia\s|daqui|tod[oa]|\d))/i, ' '), w = readWhen(said, now), l = coming(this.s, now).map((x) => x.i), i = this.like(w?.text || said, l); if (!i) return 'Não encontrei esse lembrete.'; if (!w) return `Para quando você quer mudar "${i.data.text}"?`;
      // Só a hora mudou: o dia continua o que estava marcado.
      const old = new Date(next(i, now)), spoke = /amanh|hoje|depois|dia |daqui|tod[oa]|segunda|ter[cç]a|quarta|quinta|sexta|s[áa]bado|domingo|\/|semana| de [a-zç]+eiro|minuto|\bem \d/i.test(w.phrase), d = new Date(w.at); let at = w.at; if (!spoke) { old.setHours(d.getHours(), d.getMinutes(), 0, 0); if (old.getTime() > now) at = old.getTime(); }
      const repeat = w.repeat ?? i.data.repeat as Repeat | undefined; await this.add(String(i.data.text), at, repeat, i.id); return `Mudei: ${i.data.text}, ${sayWhen(at, repeat, now)}.`;
    }
    if ((m = n.match(/^(?:conclu[aei]r?|termin[ae]i?r?|marc[ae]r?|marque|ja fiz|fiz|complet[ae]r?|completei) (?:a |minha )?tarefa (?:de |do |da )?(.{2,200}?)(?: como (?:feita|concluida|pronta))?$/))) { const i = this.like(m[1]!, openTasks(this.s)); if (!i) return 'Não encontrei essa tarefa.'; await this.s.put('task', { ...i.data, done: true }, i.id, i.local); return `Pronto: ${i.data.text}.`; }
    return null;
  }
}
/** Aviso do sistema. No navegador, só com a permissão da pessoa; no celular quem mostra é o service worker. */
export async function notify(title: string, body: string): Promise<void> {
  const t = (globalThis as any).__TAURI__?.core; if (t) return void await t.invoke('remind', { text: body }).catch(() => {});
  if (!('Notification' in globalThis) || Notification.permission !== 'granted') return;
  const r = await navigator.serviceWorker?.getRegistration().catch(() => undefined); if (r) await r.showNotification(title, { body, icon: '/icon-192.png', tag: body }).catch(() => {}); else try { new Notification(title, { body, icon: '/icon-192.png' }); } catch { /* o aviso na tela continua */ }
}
/** Pede só quando a pessoa cria um lembrete, nunca ao abrir. */
export const allow = async (): Promise<boolean> => (globalThis as any).__TAURI__ ? true : !('Notification' in globalThis) ? false : Notification.permission === 'default' ? (await Notification.requestPermission().catch(() => 'denied')) === 'granted' : Notification.permission === 'granted';
