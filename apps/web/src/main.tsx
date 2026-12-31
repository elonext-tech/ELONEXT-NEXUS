import type { Origin } from '@nexus/core/essentials/commands/index';
import { captureHint, inspectCanvas } from '@nexus/core/essentials/vision/index';
import '@nexus/design/site/fontes.css';
import 'virtual:tokens.css';
import './base.css';
import { NexusClient, NexusError, type Answer, type Command, type Hit, type Release, type Question, type Settings } from '@nexus/sdk-js';
import { detectIntent, sayWhen, yours, type Repeat } from '@nexus/core';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { browserKv } from './kv.ts';
import { Offline } from './offline.ts';
import { newer, platform, type Background, type Files, type Found, type Platform } from './platform.ts';
import { Diary, allow, coming, notify, type Ring } from './diary.ts';
import { Store, type Item, type Outcome } from './store.ts';
import { GESTURES, type Gesture } from '@nexus/design/ghost';
import { deed, gesture, reply, tone } from './gestos.ts';
import { Brand, Edit, Field, Icon, Loading, Markdown, Notice, Picture, Robot, Source, Sure, formData } from './ui.tsx';
import { mood } from './mood.ts';
import { LABEL, Operations } from './operations.ts';
import { desk } from './desk.ts';
import { told, type Weather } from './weather.ts';
import { canListen, canSpeak, listen, record, onSound, onTalk, silence, speak } from './voice.ts';

interface Turn { q: string; a?: Answer; text: string; status?: string; problem?: string; pending?: Command; /** Não existe aqui: pode ir para outro aparelho da conta. */ offer?: Command }
type Attachment = NonNullable<Question['attachments']>[number];
/** A escolha de falar vale só neste computador. Sem ela, nada grava nem sai daqui. */
const voiceOn = (): boolean => localStorage.getItem('nexus-voice') === 'on', setVoice = (on: boolean): void => localStorage.setItem('nexus-voice', on ? 'on' : 'off');
/** Conversa por voz sem tocar de novo a cada fala. Desligada até a pessoa escolher. */
const handsFree = (): boolean => localStorage.getItem('nexus-voice-loop') === 'on';
interface App { diary: Diary; client: NexusClient; store: Store; offline: Offline; host: Platform; ops: Operations }
const VIEWS = [['conversa', 'Conversa'], ['pesquisa', 'Pesquisa'], ['memoria', 'Memória'], ['ajustes', 'Ajustes']] as const;
const say = (x: unknown): string => x instanceof Error ? x.message : 'Algo não funcionou. Tente de novo.';

/** Diminui a imagem no aparelho. Redesenhar também retira localização e outros dados escondidos no arquivo. */
async function readFile(f: File, quality?: (hint: string) => void): Promise<Attachment> {
  if (!f.type.startsWith('image/')) { if (f.size > 200_000 || /^(?:audio|video|application\/(?:zip|pdf|octet))/.test(f.type)) throw new Error('Envie texto de até 200 KB ou uma imagem.'); return { type: 'text', name: f.name.slice(0, 200), data: await f.text() }; }
  const b = await createImageBitmap(f);
  try {
    const k = Math.min(1, 1280 / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
    // Advisory only. No image changes, second decode, network call, or upload size increase.
    if (quality) { const hint = captureHint(inspectCanvas(c)); if (hint) quality(hint); }
    return { type: 'image', name: f.name.slice(0, 200), mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.82).split(',')[1]! };
  } finally { b.close(); }
}

const canLook = (): boolean => !!navigator.mediaDevices?.getDisplayMedia;
/** Uma imagem só do que a pessoa escolher no seletor do sistema. A captura para na hora, e nada sai daqui antes de Enviar. */
async function look(): Promise<Attachment> {
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  try {
    const v = document.createElement('video'); v.muted = true; v.srcObject = s; await v.play(); if (!v.videoWidth) await new Promise((f) => { v.onresize = f; setTimeout(f, 2000); }); if (!v.videoWidth) throw new Error('Não consegui ver a tela. Tente de novo.');
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0); const b = await new Promise<Blob | null>((f) => c.toBlob(f, 'image/jpeg', 0.9)); if (!b) throw new Error('Não consegui ver a tela. Tente de novo.'); return await readFile(new File([b], 'sua tela', { type: 'image/jpeg' }));
  } finally { s.getTracks().forEach((t) => t.stop()); }
}

function Enter({ app, onDone }: { app: App; onDone(): void }) {
  const [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (app.host.name === 'web') void app.client.config().then((c) => { if (c.firebase) location.replace('/entrar'); }, () => {}); }, []);   // sem rede ou sem Firebase, fica aqui
  const go = async (e: Event) => { const { code = '' } = formData(e); setBusy(true); setProblem(''); try { const v = code.trim(); await app.client.register({ platform: app.host.name, ...(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}$/.test(v) ? { link_code: v } : { invite: v }) }); onDone(); } catch (x) { setProblem(say(x)); } setBusy(false); };
  return <main><form class="column" onSubmit={go}><Brand title="ELONEXT" /><p>Use o convite, ou o código mostrado em outro aparelho seu.</p><Field label="Convite ou código"><input name="code" required autocomplete="off" autocapitalize="none" /></Field><button class="primary" disabled={busy}>Entrar</button>{problem && <p class="danger" role="alert">{problem}</p>}</form></main>;
}

const OWN = ['create_note', 'create_task', 'create_event', 'forget'], VERB: Record<string, string> = { open_site: 'Abrir o site', open_app: 'Abrir', forget: 'Apagar da memória', send_message: 'Enviar mensagem para', call: 'Ligar para', set_alarm: 'Alarme', set_timer: 'Timer', media: 'Mídia', flashlight: 'Lanterna', volume: 'Volume', open_folder: 'Abrir a pasta', window: 'Janela', mute: 'Som', search_files: 'Procurar arquivo' };
const titled = (c: Command): string => `${VERB[c.name] ?? c.name} ${c.name === 'send_message' ? `${c.args.to}: ${c.args.text}` : Object.values(c.args).join(' ')}`.trim().slice(0, 200);
const PLACE: Record<string, string> = { web: 'Navegador', android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'Mac' }, called = (d: Device): string => d.name ?? PLACE[d.platform] ?? d.platform;
/** O navegador só abre sites e guarda notas; oferecer a ele o resto seria pedir algo que não vai acontecer. */
const runs = (d: Device, c: Command): boolean => d.platform !== 'web' || ['open_site', 'show_time'].includes(c.name);
type Device = Awaited<ReturnType<NexusClient['devices']>>['items'][number];
/** O que está em andamento entre os aparelhos. Executar um pedido que veio de outro sempre pede um toque aqui. */
function Shared({ app, me, devices, execute, onChange, stamp }: { app: App; me: string; devices: Device[]; execute(c: Command): Promise<string | null>; onChange(): void; stamp: number }) {
  const [note, setNote] = useState(''), act = (f: () => Promise<unknown>) => { setNote(''); void f().catch((x) => setNote(say(x))).then(() => app.ops.refresh().catch(() => {})).then(onChange); }, name = (id?: string) => { const d = devices.find((x) => x.id === id); return d ? called(d) : 'outro aparelho'; };
  const mine = app.ops.incoming(me, (n) => ['create_note', 'create_task'].includes(n) || app.host.can(n)), rest = app.ops.open().filter((o) => !mine.includes(o)).slice(0, 3); void stamp;
  return <>{note && <p class="danger" role="alert">{note}</p>}{mine.map((o) => <div class="card" key={o.id} role="group" aria-label="Pedido de outro aparelho"><p>{o.title}</p><p class="soft">Pedido de {name(o.origin)}.</p><div class="row"><button class="primary" onClick={() => act(() => app.ops.execute(o, () => execute({ ...o.command, confirm: true })))}>Executar aqui</button><button onClick={() => act(() => app.ops.cancel(o))}>Recusar</button></div></div>)}
    {rest.map((o) => <div class="card row" key={o.id}><span class="grow">{o.title}<br /><span class="soft">{LABEL[o.state]}{o.progress ? ` ${o.progress}%` : ''}{o.executor && o.executor !== me ? ` em ${name(o.executor)}` : o.target ? ` para ${name(o.target)}` : ''}</span></span>{o.state === 'paused' && <button class="plain" onClick={() => act(() => app.ops.retry(o))}>Tentar de novo</button>}<button class="plain" onClick={() => act(() => app.ops.cancel(o))}>Cancelar</button></div>)}</>;
}

function Chat({ app, settings, id }: { app: App; settings: Settings; id: string }) {
  const [turns, setTurns] = useState<Turn[]>(() => (app.store.get('conversation', id)?.data.turns ?? []) as Turn[]), [text, setText] = useState(''), [files, setFiles] = useState<Attachment[]>([]), [busy, setBusy] = useState(false), [ears, setEars] = useState<(() => void) | null>(null), [open, setOpen] = useState(false), [writing, setWriting] = useState(false), [asking, setAsking] = useState(false), [note, setNote] = useState('');
  const stop = useRef<AbortController | null>(null), end = useRef<HTMLDivElement>(null), aloud = useRef(false); const count = useRef(0);
  // Pergunta nova desce a tela; texto chegando só acompanha quem já está no fim, sem puxar quem voltou para ler.
  useEffect(() => { const m = end.current?.closest('main'), added = turns.length !== count.current; count.current = turns.length; if (m && (added || m.scrollHeight - m.scrollTop - m.clientHeight < 200)) end.current!.scrollIntoView({ block: 'end' }); }, [turns]); const hush = useRef<(() => void) | null>(null); useEffect(() => () => { hush.current?.(); stop.current?.abort(); silence(); }, []);
  const [online, setOnline] = useState(navigator.onLine), [fresh, setFresh] = useState(false), was = useRef(false);
  useEffect(() => { const f = () => setOnline(navigator.onLine); f(); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  useEffect(() => { const ended = was.current && !busy; was.current = busy; setFresh(ended); if (!ended) return; const t = setTimeout(() => setFresh(false), 1900); return () => clearTimeout(t); }, [busy]);
  const shared = !!settings.sync_operations, [mates, setMates] = useState<{ me: string; items: Device[] }>({ me: '', items: [] }), [stamp, setStamp] = useState(0), watch = useRef(0), changed = () => setStamp((n) => n + 1);
  // Sem consulta contínua: ao abrir, ao voltar para a tela, ao voltar a rede e, por até dois minutos, enquanto se acompanha um pedido feito aqui.
  useEffect(() => { if (!shared) return; const look = () => { if (!document.hidden) void app.ops.refresh().then(changed, () => {}); }; void app.client.devices().then((d) => setMates({ me: d.current, items: d.items }), () => {}); look(); const t = setInterval(() => { if (Date.now() < watch.current && app.ops.open().length) look(); }, 10_000); addEventListener('online', look); document.addEventListener('visibilitychange', look); return () => { clearInterval(t); removeEventListener('online', look); document.removeEventListener('visibilitychange', look); }; }, [shared]);
  const others = mates.items.filter((d) => d.id !== mates.me);
  const sendTo = async (c: Command, target: string) => { try { await app.ops.send(titled(c), { name: c.name, args: c.args }, target); watch.current = Date.now() + 120_000; changed(); return 'Enviado. Vai aparecer lá quando o ELONEXT abrir ou sincronizar.'; } catch (x) { return say(x); } };
  const last = (f: (t: Turn) => Turn) => setTurns((all) => { const n = [...all.slice(0, -1), f(all.at(-1)!)]; return n; });
  const again = useRef<(() => void) | null>(null), all = useRef(turns), work = useRef<Promise<void> | null>(null); all.current = turns;
  const finish = (t: Partial<Turn>) => { setTurns((all) => { const { status: _, ...old } = all.at(-1)!, n = [...all.slice(0, -1), { ...old, ...t }]; void app.store.put('conversation', { turns: n.slice(-40).map(({ q, a, text }) => ({ q, text, ...(a ? { a: { ...a, steps: undefined } } : {}) })) }, id, !settings.sync_conversations); return n; }); if (aloud.current && t.text) speak(t.text, () => { if (handsFree() && aloud.current && !document.hidden) setTimeout(() => again.current?.(), 350); }); };

  /** O gesto do resultado espera a tela sair do “pensando”. */ const after = useRef<Gesture | null>(null); useEffect(() => { if (fresh && !turns.at(-1)?.problem) gesture(after.current); if (fresh) after.current = null; }, [fresh]);
  useEffect(() => { const k = 'nexus-visto', old = Number(localStorage.getItem(k) ?? 0), mark = () => localStorage.setItem(k, String(Date.now())), t = old && Date.now() - old > 1_800_000 ? setTimeout(() => gesture('welcome'), 900) : 0; mark(); document.addEventListener('visibilitychange', mark); return () => { clearTimeout(t); document.removeEventListener('visibilitychange', mark); }; }, []);
  const asked = shared ? app.ops.incoming(mates.me, () => true).length : 0, knew = useRef(asked); useEffect(() => { if (asked > knew.current) gesture('message'); knew.current = asked; }, [asked]);
  const [doing, setDoing] = useState(false), [talking, setTalking] = useState(false); useEffect(() => onTalk(setTalking), []);
  const face = mood({ ears: !!ears && open, waking: !!ears && !open && !writing, busy: busy || writing, doing, talking, online, fresh, pending: !!(turns.at(-1)?.pending ?? turns.at(-1)?.offer), problem: !!turns.at(-1)?.problem });
  const float = app.host.ghost; useEffect(() => { float?.show(face, 0); return float && onSound((v) => float.show(face, v)); }, [face]); useEffect(() => () => float?.show('idle', 0), []);
  // O painel de vidro do computador: a pergunta que espera um sim, ou a resposta que chegou com a janela fora da frente. Cada pergunta aceita uma resposta só.
  const card = useRef({ id: 0, told: turns.at(-1) as Turn | undefined, run: null as ((yes: boolean) => void) | null, up: false });
  useEffect(() => { if (!float) return; const g = globalThis as { __elonextAnswer?: (id: number, yes: boolean) => void }; g.__elonextAnswer = (id, yes) => { const k = card.current, run = k.run; if (id !== k.id) return; k.run = null; run?.(yes); }; return () => { delete g.__elonextAnswer; float.card(null); }; }, []);
  useEffect(() => {
    const k = card.current, t = turns.at(-1); if (!float || !t) return; if (busy && !t.pending) { if (k.up) { k.up = false; float.card(null); } return; } if (t === k.told) return; k.told = t; k.up = true; const id = ++k.id; k.run = null;
    if (t.pending) { const c = t.pending, text = c.name === 'send_message'; k.run = (yes) => void decide(yes); return float.card({ id, title: text ? `Enviar para ${c.args.to}` : 'Confirmar', ...(text ? { under: app.host.can(c.name) ? 'Posso enviar?' : 'WhatsApp · você confere e envia por lá' } : {}), text: text ? String(c.args.text ?? '') : consent(app, c), ask: { yes: text ? app.host.can(c.name) ? 'Enviar' : 'Abrir' : 'Confirmar', no: 'Cancelar' } }); }
    const text = t.problem ?? t.text; if (text) float.card({ id, title: t.problem ? 'Não deu certo' : t.q, text, ...(t.a?.weather ? { weather: t.a.weather } : {}) });
  }, [turns, busy]);
  const decide = async (yes: boolean) => finish({ text: yes ? await execute(all.current.at(-1)!.pending!) : 'Cancelado.', pending: undefined as never });
  async function execute(c: Command): Promise<string> { setDoing(true); try { const s = await perform(c); if (s) after.current = deed(c); if (c.name === 'set_timer' && /^Temporizador iniciado/.test(s ?? '')) countTo(Date.now() + Number(c.args.seconds) * 1000); return s ?? 'Este comando não existe aqui. No Android, use o aplicativo ELONEXT.'; } finally { setDoing(false); } }
  async function perform(c: Command): Promise<string | null> {
    const t = String(c.args.text ?? '');
    if (c.name === 'create_note') { const how = await app.store.keep({ text: t, ...(c.args.about ? { about: String(c.args.about) } : {}) }); return c.args.about ? `${how === 'changed' ? 'Atualizei' : 'Guardei'}. ${yours(t)}` : 'Anotado.'; }
    if (c.name === 'forget') { const i = app.store.find(String(c.args.query))[0]; if (!i) return 'Não encontrei isso no que você guardou.'; await app.store.remove(i.collection, i.id); return 'Apaguei da sua memória.'; }
    if (c.name === 'create_task' || c.name === 'create_event') { const made = await app.diary.remind(t); if (made) return made + ((await allow()) ? app.host.version ? ' Deixe o ELONEXT aberto, mesmo em segundo plano, para ele avisar.' : ' Aqui no navegador, o aviso aparece enquanto o ELONEXT estiver aberto.' : ' O navegador não deixa mostrar avisos; ele aparece aqui dentro, com o ELONEXT aberto.'); }
    if (!app.host.can(c.name) && c.name === 'set_alarm') return perform({ name: 'create_task', args: { text: `Alarme às ${c.args.time}` }, confirm: false });
    if (!app.host.can(c.name) && c.name === 'set_timer') { const at = Date.now() + Number(c.args.seconds) * 1000; await app.diary.add('O tempo acabou', at); countTo(at); await allow(); return 'Contando. Deixe esta página aberta.'; }
    // Aqui não há como enviar: abre o texto pronto, e quem envia é a pessoa.
    if (!app.host.can(c.name) && c.name === 'send_message') { await app.host.run({ name: 'open_site', args: { url: 'https://wa.me/?text=' + encodeURIComponent(t) }, confirm: false }); return `Abri o WhatsApp com o texto pronto. Escolha ${c.args.to} e toque em enviar. Eu não enviei nada.`; }
    if (c.name === 'create_task') { await app.store.put('task', { text: t, done: false }); return 'Tarefa criada.'; }
    if (c.name === 'search_files' && app.host.files) { sessionStorage.setItem('files', String(c.args.query ?? '')); location.hash = 'pesquisa'; return 'Veja em Pesquisa.'; }
    if (c.name === 'create_event') { sessionStorage.setItem('event', t); location.hash = 'memoria'; return 'Escolha a data e a hora em Memória.'; }
    if (c.name === 'operation') { if (!shared) return 'Ligue "Operações entre aparelhos" nos Ajustes para eu acompanhar isso.'; try { const s = await app.ops.speak(String(c.args.action)); changed(); return s; } catch (x) { return say(x); } }
    try { return await app.host.run(c); } catch (x) { return typeof x === 'string' ? x : say(x); }
  }
  /** Pedido novo cancela o anterior, até na central, e só começa quando ele largou a tela. */
  async function send(raw: string, origin?: Origin) { const q = raw.trim(); if (!q) return; silence(); while (work.current) { stop.current?.abort(); await work.current; await new Promise((f) => setTimeout(f)); } const w = handle(q, origin); work.current = w; try { await w; } finally { if (work.current === w) work.current = null; } }
  /** Quem escolheu um jeito de conversar recebe a saudação dele, que está na central e não usa IA. Sem rede, vale a de sempre. */
  const styled = Object.keys(settings.personality ?? {}).length > 0;
  async function handle(q: string, origin?: Origin) {
    const history = all.current.slice(-6).filter((t) => t.text && !t.problem).flatMap((t) => [{ role: 'user' as const, text: t.q.slice(0, 4000) }, { role: 'assistant' as const, text: t.text.slice(0, 4000) }]);
    setText(''); setNote(''); setTurns((t) => [...t, { q, text: '' }]); setBusy(true); after.current = tone(q); const sent = files; setFiles([]);
    const settle = async (a: Answer) => { if (a.command?.name === 'forget' && !app.store.find(String(a.command.args.query)).length) return finish({ a, text: await execute(a.command) }); if (a.command) { if (shared && others.some((d) => runs(d, a.command!)) && a.command.name !== 'operation' && !OWN.includes(a.command.name) && a.command.name !== 'search_files' && !app.host.can(a.command.name)) return last((t) => ({ ...t, a, offer: a.command! })); return app.host.needsConfirmation(a.command) ? last((t) => ({ ...t, a, pending: a.command! })) : finish({ a, text: await execute(a.command) }); } after.current ??= reply(a); finish({ a, text: a.text }); };
    try {
      const own = sent.length || !app.host.version ? null : desk(q); if (own && app.host.can(own.name)) { finish({ text: await execute(own) }); setBusy(false); return; }
      const dates = sent.length ? null : await app.diary.speak(q); if (dates !== null) { if (/^Pronto:/.test(dates)) after.current = 'proud'; finish({ text: dates }); setBusy(false); return; }
      const near = sent.length || styled && online && detectIntent(q, history.length > 0).type === 'chat' ? null : app.offline.answer(q, history.length > 0, origin);
      if (near && (near.command || !near.notice)) await settle(near);                                   // conta, conversa curta e comando: na hora, sem rede
      else if (!sent.length && detectIntent(q).type === 'personal') { const own = app.store.find(q); finish({ text: own.length > 1 ? own.slice(0, 5).map((i) => '- ' + yours(String(i.data.text))).join('\n') : own.length ? yours(String(own[0]!.data.text)) : 'Não encontrei isso no que você guardou.' }); }
      else {
        stop.current = new AbortController();
        const a = await app.client.ask({ question: q, language: 'pt', ...(history.length ? { history } : {}), ...(sent.length ? { attachments: sent } : {}), ...(settings.share_default ? { share: true } : {}) },
          { status: (status) => { if (/^(?:pesquis|procur)/.test(status)) gesture('search'); last((t) => ({ ...t, status })); }, delta: (d) => last((t) => ({ ...t, text: t.text + d })), replace: (d) => last((t) => ({ ...t, text: d })) }, stop.current.signal);
        { const { weather: _, ...plain } = a; void app.offline.remember(q, plain); } await settle(a);
      }
    } catch (x) {
      const kept = x instanceof NexusError && ['offline', 'incomplete', 'unavailable'].includes(x.code) ? app.offline.answer(q) : null;
      if (kept) finish({ a: kept, text: kept.text }); else finish({ problem: say(x), text: '' });
    }
    setBusy(false);
  }
  const show = async () => { try { const f = await look(); setFiles((l) => [...l, f].slice(-4)); setNote('A imagem da tela só sai daqui quando você tocar em Enviar.'); } catch (x) { setNote((x as { name?: string } | null)?.name === 'NotAllowedError' ? 'Você não autorizou ver a tela.' : say(x)); } };
  const attach = async (e: Event) => { const i = e.currentTarget as HTMLInputElement; try { const hints: string[] = [], next = await Promise.all([...i.files ?? []].slice(0, 4).map((f) => readFile(f, (h) => hints.push(h)))); setFiles(next); setNote(hints[0] ?? ''); } catch (x) { setNote(say(x)); } i.value = ''; };
  const central = app.host.name === 'windows', hear = () => {
    if (ears) { ears(); setEars(null); setTimeout(() => gesture('privacy'), 60); return; } if (central && !voiceOn()) { setAsking(true); return; } silence(); stop.current?.abort(); setNote(''); setOpen(false); setWriting(false);
    const on = { start: () => setOpen(true), wait: () => { setOpen(false); setWriting(true); }, text: (t: string, final: boolean) => { setText(t); if (final) { aloud.current = true; void send(t, { input: 'asr', final: true, language: 'pt-BR' }); } }, end: (p?: string) => { hush.current = null; setEars(null); setOpen(false); setWriting(false); if (p) setNote(p); } };
    const off = central ? record(on, async (wav, signal) => (await app.client.transcribe(wav, voiceOn(), [], signal)).text) : listen(on); hush.current = off; setEars(() => off);
  }; again.current = ears || busy ? null : hear;
  return <><main><div class="column" aria-live="polite" aria-busy={busy}><Robot state={face} /><Countdown app={app} />{!turns.length && <Newer app={app} />}{shared && <Shared app={app} me={mates.me} devices={mates.items} execute={(c) => OWN.includes(c.name) ? perform(c) : app.host.run(c)} onChange={changed} stamp={stamp} />}{!turns.length && <p class="soft">Pergunte algo, anote uma ideia ou peça uma conta.</p>}
    {turns.map((t, i) => <><p class="me" key={'q' + i}>{t.q}</p><Reply key={'a' + i} t={t} app={app} others={others} onSend={async (d) => finish({ text: d ? await sendTo(t.offer!, d) : 'Cancelado.', offer: undefined as never })} onRun={(yes) => { card.current.run = null; void decide(yes); }} /></>)}<div ref={end} /></div></main>
    <form class="composer" onSubmit={(e) => { e.preventDefault(); aloud.current = false; void send(text); }}>{asking && <div class="card" role="alertdialog" aria-label="Usar a voz"><p>Usar a voz neste computador?</p><p class="soft">O microfone só abre quando você toca em Falar e fecha quando você termina a frase. A frase vai para a central do ELONEXT virar texto e não fica guardada. Você pode desligar em Ajustes.</p><div class="row"><button type="button" class="primary" onClick={() => { setVoice(true); setAsking(false); hear(); }}>Usar a voz</button><button type="button" onClick={() => setAsking(false)}>Agora não</button></div></div>}{note && <p class="warning" role="status">{note}</p>}{files.length > 0 && <div class="row soft">{files.map((f) => f.name).join(', ')}<button type="button" class="plain" onClick={() => setFiles([])}>Retirar</button></div>}
      <div class="row"><textarea class="grow" rows={1} aria-label="Mensagem" placeholder="Mensagem" value={text} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit(); } }} /></div>
      <div class="row"><label class="button row"><Icon name="attach" />Anexar<input type="file" multiple accept="image/*,text/*,.md,.csv,.json" onChange={attach} /></label>{canLook() && <button type="button" onClick={() => void show()}>Mostrar tela</button>}{(central || canListen()) && <button type="button" aria-pressed={!!ears} onClick={() => { aloud.current = false; hear(); }}><Icon name="mic" />{ears ? 'Parar' : 'Falar'}</button>}<span class="grow" />{busy ? <button type="button" onClick={() => stop.current?.abort()}>Cancelar</button> : <button class="primary" disabled={!text.trim()}><Icon name="send" />Enviar</button>}</div></form></>;
}
const NOTICE: Record<string, string> = { no_provider: 'Não encontrei isso no que já está guardado, e a pesquisa com IA está desligada.', quota_exhausted: 'O limite de hoje acabou. O que já está guardado continua funcionando.', provider_failed: 'Não consegui uma resposta agora. Tente mais tarde.' };
/** A dúvida aparece junto da resposta, não escondida. */
const DOUBT: Record<string, string> = { unsourced: 'Escrita por IA, sem fonte. Pode conter erro.', stale: 'Fonte antiga: pode ter mudado.', under_review: 'Alguém apontou erro nesta resposta. Ela está em revisão.' };
const consent = (app: App, c: Command): string => `${({ open_site: 'abrir o site', open_app: 'abrir o aplicativo', forget: 'apagar da sua memória', send_message: app.host.can('send_message') ? 'enviar mensagem' : 'abrir o WhatsApp com a mensagem para', call: 'ligar' } as Record<string, string>)[c.name] ?? c.name} ${c.name === 'forget' ? `“${app.store.find(String(c.args.query))[0]?.data.text ?? c.args.query}”` : Object.values(c.args).join(' ')}`;
function Forecast({ w }: { w: Weather }) { const s = told(w); return <section class="sky" aria-label="Previsão do tempo"><p><strong>{s.place}</strong><br /><span class="soft">{s.when}</span></p><p class="row"><strong class="degrees">{s.degrees}</strong><span>{s.sky}<br />{s.range}</span></p><p class="soft">{s.air}</p>{s.hours.length > 0 && <p>{s.hours.join('   ')}</p>}<p class="soft">Estimativa. {s.source}</p></section>; }
function Reply({ t, app, onRun, others, onSend }: { t: Turn; app: App; onRun(yes: boolean): void; others: Device[]; onSend(device: string | null): void }) {
  const [rated, setRated] = useState<'good' | 'wrong'>(), [lost, setLost] = useState(false), a = t.a, rate = (v: 'good' | 'wrong') => { if (v === 'wrong') void app.offline.forget(t.q); return app.client.feedback(a!.id, v, undefined, v === 'wrong' ? { question: t.q, text: t.text } : undefined).then(() => { setLost(false); setRated(v); }, () => setLost(true)); };
  if (t.offer) return <div class="card" role="alertdialog" aria-label="Enviar a outro aparelho"><p>{titled(t.offer)}</p><p class="soft">Isto não roda aqui. Em qual aparelho?</p><div class="row">{others.filter((d) => runs(d, t.offer!)).map((d) => <button key={d.id} onClick={() => onSend(d.id)}>{called(d)}</button>)}<button class="plain" onClick={() => onSend(null)}>Cancelar</button></div></div>;
  if (t.pending) return <div class="card" role="alertdialog" aria-label="Confirmar"><p>Confirmar: {consent(app, t.pending)}</p><div class="row"><button class="primary" onClick={() => onRun(true)}>Confirmar</button><button onClick={() => onRun(false)}>Cancelar</button></div></div>;
  return <div class="card">{t.problem ? <p class="danger" role="alert">{t.problem}</p> : <Markdown text={t.text || (a?.kind === 'unavailable' ? NOTICE[a.notice ?? ''] ?? 'Não encontrei uma resposta segura.' : t.status ?? 'Um momento…')} />}
    {a?.weather && !t.problem && <Forecast w={a.weather} />}
    {a?.kind === 'answer' && t.text && DOUBT[a.notice ?? ''] && <p class="warning soft">{DOUBT[a.notice!]}</p>}
    {a?.citations?.some((c) => c.source === 'Wikimedia Commons') && <div class="pictures">{a.citations.map((c) => <figure key={c.n}><Picture url={c.url} title={c.title} /><figcaption class="soft">{c.author}. {c.license}</figcaption></figure>)}</div>}
    {!!a?.citations?.length && <details><summary class="soft">{a.verified ? 'Conferida em' : 'Fontes:'} {a.citations.map((c) => c.source).filter((s, i, l) => l.indexOf(s) === i).join(', ')}</summary>{a.citations.map((c) => <p class="soft">[{c.n}] <Source url={c.url}>{c.title}</Source>. {c.license}{c.date ? `. ${c.date}` : ''}</p>)}</details>}
    {a && a.id !== 'local' && a.kind === 'answer' && !['clarify', 'ambiguous'].includes(a.notice ?? '') && !t.problem && <div class="row quiet"><span class="grow soft" role="status">{lost && 'Não consegui registrar. Tente de novo.'}</span>{canSpeak() && <button class="plain" onClick={() => speak(t.text)}>Ouvir</button>}{rated ? <span class="soft">{rated === 'wrong' ? 'Obrigado. A pergunta e a resposta foram para revisão.' : 'Obrigado.'}</span> : <><button class="plain" onClick={() => rate('good')}>Correta</button><button class="plain" onClick={() => rate('wrong')}>Errada</button></>}</div>}</div>;
}

function Search({ app }: { app: App }) {
  const [items, setItems] = useState<Hit[] | null>(null), [next, setNext] = useState<string>(), [q, setQ] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const run = async (query: string, cursor?: string) => { setProblem(''); setBusy(true); try { const r = await app.client.search(query, cursor); setQ(query); setItems((o) => cursor ? [...o ?? [], ...r.items] : r.items); setNext(r.next_cursor); } catch (x) { setProblem(say(x)); } setBusy(false); };
  return <main><div class="column"><form class="row" onSubmit={(e) => void run(formData(e).q ?? '')}><input class="grow" name="q" type="search" required aria-label="Pesquisar no conhecimento" placeholder="O que você procura?" /><button class="primary" disabled={busy}>Pesquisar</button></form><Notice text={problem} />{busy && <Loading>Procurando…</Loading>}{!busy && !items && !problem && <p class="soft">Textos conferidos que o ELONEXT já guardou, cada um com a sua fonte.</p>}{!busy && items && !items.length && <p class="soft">Nada guardado sobre isso ainda.</p>}
    {items?.map((h) => <article class="card" key={h.id}><h3><Source url={h.url}>{h.title}</Source></h3><p>{h.excerpt}</p><p class="soft">{h.source}. {h.license}</p></article>)}{next && <button disabled={busy} onClick={() => run(q, next)}>Mostrar mais</button>}{app.host.files && <LocalFiles files={app.host.files} />}</div></main>;
}

function LocalFiles({ files }: { files: Files }) {
  const [folders, setFolders] = useState<string[]>([]), [found, setFound] = useState<Found[] | null>(null), [note, setNote] = useState(''), [first] = useState(() => { const q = sessionStorage.getItem('files') ?? ''; sessionStorage.removeItem('files'); return q; });
  const fail = (x: unknown) => setNote(typeof x === 'string' ? x : say(x)), look = (q: string) => files.search(q).then((r) => { setFound(r); setNote(''); }, fail); useEffect(() => { files.folders().then(setFolders, fail); if (first) void look(first); }, []);
  return <><h2>Arquivos deste computador</h2><p class="soft">Só procuro nas pastas que você escolher. Nada sai do computador.</p>{folders.map((p) => <div class="card row" key={p}><span class="grow">{p}</span><button class="plain danger" onClick={() => files.forget(p).then(setFolders, fail)}>Retirar</button></div>)}<div class="row"><button onClick={() => files.pick().then(setFolders, fail)}>Escolher pasta</button></div>
    {folders.length > 0 && <form class="row" onSubmit={(e) => void look(formData(e).q ?? '')}><input class="grow" name="q" type="search" required defaultValue={first} aria-label="Procurar arquivo" placeholder="Procurar arquivo" /><button>Procurar</button></form>}{note && <p class="danger" role="alert">{note}</p>}{found && !found.length && <p class="soft">Nenhum arquivo encontrado.</p>}{found?.map((f) => <div class="card row" key={f.path}><span class="grow">{f.name}</span><button class="plain" onClick={() => files.open(f.path).catch(fail)}>Abrir</button></div>)}</>;
}

/** Apagar da memória é um toque só; por isso a volta fica à mão até a pessoa fechar ou sair da tela. */
function useUndo(s: Store): [(i: Item) => void, () => ReturnType<typeof Notice>] {
  const [gone, setGone] = useState<Item>(), back = () => { void s.put(gone!.collection, gone!.data, gone!.id, gone!.local); setGone(undefined); };
  return [(i) => { void s.remove(i.collection, i.id); setGone(i); }, () => gone ? <div class="notice undo" role="status"><span class="grow">Apagado.</span><button type="button" class="plain" onClick={back}>Desfazer</button><button type="button" class="plain" onClick={() => setGone(undefined)}>Fechar</button></div> : null];
}
const local = (at: number): string => { const d = new Date(at); return new Date(at - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const Again = ({ value = '' }: { value?: string }) => <select name="repeat" aria-label="Repetir" defaultValue={value}><option value="">Uma vez</option><option value="day">Todo dia</option><option value="weekdays">Segunda a sexta</option><option value="week">Toda semana</option><option value="month">Todo mês</option><option value="year">Todo ano</option></select>;
function Memory({ app }: { app: App }) {
  const s = app.store, [erase, undo] = useUndo(s), [edit, setEdit] = useState<string>(), [text] = useState(() => { const t = sessionStorage.getItem('event') ?? ''; sessionStorage.removeItem('event'); return t; });
  const row = (i: Item, extra?: string) => <div class="card" key={i.id}>{edit === i.id ? <form class="row" onSubmit={(e) => { const d = formData(e), t = d.text?.trim(), at = new Date(d.at ?? '').getTime(); if (t) void (at ? app.diary.add(t, at, (d.repeat || undefined) as Repeat | undefined, i.id) : s.put(i.collection, { ...i.data, text: t }, i.id, i.local)); setEdit(undefined); }}><Edit value={i.data.text} />{i.collection === 'event' && <><input class="when" name="at" type="datetime-local" required aria-label="Nova data e hora" defaultValue={local(i.data.at)} /><Again value={i.data.repeat} /></>}<button class="primary">Salvar</button></form>
    : <div class="row">{i.collection === 'task' && <input type="checkbox" aria-label={'Concluir ' + i.data.text} checked={!!i.data.done} onChange={() => s.put('task', { ...i.data, done: !i.data.done }, i.id, i.local)} />}<span class={'grow' + (i.data.done ? ' done' : '')}>{extra && <span class="soft">{extra} </span>}{i.data.text}{i.local && <span class="soft"> (só neste aparelho)</span>}</span><button class="plain" onClick={() => setEdit(i.id)}>Editar</button><button class="plain danger" onClick={() => erase(i)}>Apagar</button></div>}</div>;
  const none = (l: Item[], text: string) => !l.length && <p class="soft">{text}</p>;
  const add = (c: 'note' | 'task') => (e: Event) => { const f = e.currentTarget as HTMLFormElement, t = formData(e).text?.trim(); if (t) void s.put(c, c === 'task' ? { text: t, done: false } : { text: t }); f.reset(); };
  const event = (e: Event) => { const f = e.currentTarget as HTMLFormElement, d = formData(e), at = new Date(d.at ?? '').getTime(); if (d.text?.trim() && at) void app.diary.add(d.text.trim(), at, (d.repeat || undefined) as Repeat | undefined).then(allow); f.reset(); }, soon = coming(s, Date.now() - 3_600_000);
  return <main><div class="column"><h2>Agenda e lembretes</h2><form class="row" onSubmit={event}><input class="grow wide" name="text" required aria-label="Evento" placeholder="Evento" defaultValue={text} /><input class="when" name="at" type="datetime-local" required aria-label="Data e hora" /><Again /><button>Adicionar</button></form>{none(soon.map((x) => x.i), 'Nenhum evento marcado.')}{soon.map(({ i, at }) => row(i, sayWhen(at, i.data.repeat)))}
    <h2>Tarefas</h2><form class="row" onSubmit={add('task')}><input class="grow" name="text" required aria-label="Tarefa" placeholder="Tarefa" /><button>Adicionar</button></form>{none(s.list('task'), 'Nenhuma tarefa.')}{s.list('task').map((i) => row(i))}
    <h2>Notas</h2><form class="row" onSubmit={add('note')}><input class="grow" name="text" required aria-label="Nota" placeholder="Nota" /><button>Adicionar</button></form>{none(s.list('note'), 'Nenhuma nota. Na conversa, comece com "anota".')}{s.list('note').map((i) => row(i))}{undo()}</div></main>;
}

/** No computador: avisa da versão nova e leva à página oficial. Instalar continua sendo decisão da pessoa. */
function Newer({ app }: { app: App }) {
  const [on, setOn] = useState(false), { host } = app;
  // O programa pode ficar dias aberto: olha de novo a cada seis horas e quando a rede volta.
  useEffect(() => { if (!host.version) return; const look = () => void fetch(host.base + '/v1/downloads').then((r) => r.json()).then((d) => setOn(newer(d.items, host.name, host.version!))).catch(() => { /* sem rede, sem aviso */ }); look(); const t = setInterval(look, 6 * 3_600_000); addEventListener('online', look); return () => { clearInterval(t); removeEventListener('online', look); }; }, []);
  return on ? <div class="card row" role="status"><span class="grow">Há uma atualização do ELONEXT</span><button onClick={() => void host.run({ name: 'open_site', args: { url: host.base + '/baixar' }, confirm: false } as Command)}>Ver e baixar</button></div> : null;
}
/** Só aparece o que já foi publicado de verdade no painel. */
function Installers({ app }: { app: App }) {
  const [list, setList] = useState<Release[]>([]); useEffect(() => { if (app.host.name === 'web') void Promise.all((['android', 'windows', 'linux', 'macos'] as const).map((p) => app.client.update(p).catch(() => null))).then((l) => setList(l.filter((r) => r !== null))); }, []); if (!list.length || app.host.name !== 'web') return null;
  return <><h2>Aplicativos</h2>{list.map((r) => <div class="card" key={r.id}><div class="row"><span class="grow">{{ android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS' }[r.platform] ?? r.platform}<span class="soft"> {(r.size / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB</span></span><a class="button" href={r.path} download>Baixar</a></div>{r.channel === 'beta' && <p>Versão {r.version_name}, só nesta conta até ser liberada para todos.</p>}{r.notes && <p class="soft">{r.notes}</p>}{!r.cert_sha256 && <p class="warning soft">Instalador sem assinatura: o sistema vai avisar antes de abrir.</p>}<details><summary class="soft">Conferir o arquivo</summary><p class="soft mono">SHA-256 {r.sha256}</p>{r.cert_sha256 && <p class="soft mono">Certificado {r.cert_sha256}</p>}</details></div>)}</>;
}

function Behind({ b, fail }: { b: Background; fail(x: unknown): void }) {
  const [s, setS] = useState<Awaited<ReturnType<Background['state']>>>(null), load = () => b.state().then(setS, () => {}); useEffect(() => { void load(); }, []); if (!s) return null;
  const option = (on: boolean, change: (v: boolean) => Promise<void>, label: string, help: string) => <label class="check"><input type="checkbox" checked={on} onChange={(e) => void change(e.currentTarget.checked).catch(fail).then(load)} /><span>{label}<br /><span class="soft">{help}</span></span></label>;
  return <><h2>Neste computador</h2>{option(s.keep, b.keep, 'Continuar aberto ao fechar a janela', 'Temporizadores e a cápsula continuam funcionando. Para voltar, abra o ELONEXT de novo.')}{option(s.start, b.start, 'Abrir junto com o computador', 'Abre sem mostrar a janela.')}
    <p class="soft">{s.shortcut ? 'Ctrl+Shift+E traz o ELONEXT de qualquer programa.' : 'Outro programa já usa Ctrl+Shift+E. O atalho do ELONEXT está desligado.'}</p>{s.keep && <div class="row"><button onClick={() => void b.quit()}>Encerrar o ELONEXT</button></div>}</>;
}
function About({ app }: { app: App }) {
  const [v, setV] = useState(app.host.version ?? ''); useEffect(() => { if (!v) void fetch(app.host.base + '/v1/version').then((r) => r.json()).then((d: { version: string }) => setV(d.version), () => {}); }, []);
  return <><h2>Sobre</h2><p class="soft">{app.host.name === 'web' ? 'ELONEXT no navegador' : `ELONEXT para ${PLACE[app.host.name]}`}{v && `, versão ${v}`}.</p><div class="row"><button onClick={() => void app.host.run({ name: 'open_site', args: { url: new URL(app.host.base + '/privacidade', location.href).href }, confirm: false } as Command)}>Política de privacidade</button></div></>;
}

/** Todos os movimentos, para ver. Tocar aqui não liga microfone nem executa nada. */
function Moves() {
  const [on, setOn] = useState(false);
  return <><h2>Movimentos do robô</h2>{on ? <><Robot state="idle" /><div class="row">{(Object.keys(GESTURES) as Gesture[]).map((g) => <button key={g} onClick={() => gesture(g)}>{GESTURES[g][2]}</button>)}</div></> : <div class="row"><button onClick={() => setOn(true)}>Ver os movimentos</button></div>}</>;
}
const STYLE: Array<[string, string]> = [['', 'Padrão'], ['equilibrado', 'Equilibrado'], ['cordial', 'Cordial'], ['bem_humorado', 'Bem-humorado'], ['direto', 'Direto'], ['didatico', 'Didático'], ['tecnico', 'Técnico'], ['calmo', 'Calmo'], ['motivador', 'Motivador'], ['casual', 'Casual'], ['formal', 'Formal']];
const CALL: Array<[string, string]> = [['none', 'Nenhum'], ['nome', 'Meu nome'], ['senhor', 'Senhor'], ['senhora', 'Senhora'], ['amigo', 'Amigo'], ['amiga', 'Amiga'], ['chefe', 'Chefe'], ['campeao', 'Campeão'], ['campea', 'Campeã'], ['meu_rei', 'Meu rei'], ['minha_rainha', 'Minha rainha'], ['princesa', 'Princesa'], ['meu_bem', 'Meu bem']];
/** Como o TITAN conversa com esta conta. O tratamento só é guardado depois de escolhido aqui, e "Nenhum" apaga. */
/** Só aparece para a conta de teste: quem diz isso é a central, nunca a tela. */
function Beta({ app }: { app: App }) {
  const [a, setA] = useState<{ channel?: string; revision?: number; features?: string[] }>({}), [note, setNote] = useState(''), load = () => app.client.account().then(setA); useEffect(() => { void load().catch(() => {}); }, []); if (a.channel !== 'beta') return null;
  const run = (work: Promise<unknown>, said: string) => { setNote(''); work.then(() => setNote(said), (x) => setNote(say(x))); };
  return <><h2>Canal Beta</h2><div class="card"><p>Revisão {a.revision}. Em teste: {a.features?.join('; ') || 'nada novo'}.</p><div class="row"><button onClick={() => run(Promise.all([load(), app.store.sync()]), 'Atualizado.')}>Atualizar</button></div>
    <form class="row" onSubmit={(e) => { const form = e.currentTarget, text = formData(e).text; run(app.client.ask({ question: 'reportar erro: ' + text }).then((r) => { form.reset(); return r; }), 'Erro enviado. Ele aparece no painel, em Canais.'); }}><input class="grow" name="text" minLength={4} maxLength={900} required placeholder="O que deu errado" aria-label="Reportar erro" /><button>Reportar erro</button></form>{note && <p class="soft" role="status">{note}</p>}</div></>;
}
function Manner({ app, settings, onSettings, fail }: { app: App; settings: Settings; onSettings(s: Settings): void; fail(x: unknown): void }) {
  const p = settings.personality ?? {}, [naming, setNaming] = useState(false), put = async (next: NonNullable<Settings['personality']>) => { try { onSettings((await app.client.settings({ personality: next })).settings); setNaming(false); } catch (x) { fail(x); } };
  const calls = (vocative: string, name?: string) => { const { vocative: _, name: __, vocative_consent: ___, ...rest } = p; return put(vocative === 'none' ? rest : { ...rest, vocative, vocative_consent: true, ...(name ? { name } : {}) }); };
  return <><h2>Jeito de conversar</h2><div class="card"><Field label="Estilo"><select value={p.style ?? ''} onChange={(e) => { const { style: _, ...rest } = p, v = e.currentTarget.value; void put(v ? { ...rest, style: v } : rest); }}>{STYLE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
    <Field label="Humor"><select value={p.humor === undefined ? '' : String(p.humor)} onChange={(e) => { const { humor: _, ...rest } = p, v = e.currentTarget.value; void put(v ? { ...rest, humor: Number(v) } : rest); }}><option value="">Padrão</option><option value="0">Sem humor</option><option value="1">Leve</option><option value="2">Solto</option></select></Field>
    <Field label="Como quer ser chamado"><select value={naming ? 'nome' : p.vocative ?? 'none'} onChange={(e) => { const v = e.currentTarget.value; if (v === 'nome') setNaming(true); else void calls(v); }}>{CALL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
    {(naming || p.vocative === 'nome') && <form class="row" onSubmit={(e) => void calls('nome', formData(e).name)}><input class="grow" name="name" maxLength={32} required defaultValue={p.name ?? ''} aria-label="Nome" /><button>Salvar</button></form>}<p class="soft">Vale em todos os aparelhos da conta. O nome não vai para a IA nem aparece em assunto sensível. Direto, Técnico e Formal não usam tratamento.</p></div></>;
}
/** O tempo que a pessoa pediu para contar. Muda uma vez por minuto; no último, uma por segundo. */
const COUNT = 'nexus-contagem', countTo = (at: number): void => { sessionStorage.setItem(COUNT, String(at)); dispatchEvent(new Event(COUNT)); };
/** Na Web o aviso é um item da agenda: apagado lá, não há mais o que contar. */
const counting = (app: App): number => { const at = Number(sessionStorage.getItem(COUNT)) || 0; return app.host.can('set_timer') || app.store.list('event').some((i) => i.data.at === at) ? at : 0; };
function Countdown({ app }: { app: App }) {
  const [, tick] = useState(0), left = Math.ceil((counting(app) - Date.now()) / 1000);
  useEffect(() => { const on = () => tick((n) => n + 1); addEventListener(COUNT, on); return () => removeEventListener(COUNT, on); }, []);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => tick((n) => n + 1), left <= 60 ? 1000 : ((left - 1) % 60 + 1) * 1000); return () => clearTimeout(t); });
  return left <= 0 ? null : <p class="soft" role="timer">{left <= 60 ? `Faltam ${left} s` : `Faltam ${Math.ceil(left / 60)} min`}</p>;
}
function Preferences({ app, settings, onSettings, onOut, onNew }: { app: App; settings: Settings; onSettings(s: Settings): void; onOut(): void; onNew(id?: string): void }) {
  const [drop, undo] = useUndo(app.store), [code, setCode] = useState(''), [problem, setProblem] = useState(''), [sure, setSure] = useState(false), [devices, setDevices] = useState<Awaited<ReturnType<NexusClient['devices']>>>(), [login, setLogin] = useState(false);
  const load = () => app.client.devices().then(setDevices, (x) => setProblem(say(x))); useEffect(() => { void load(); if (app.host.name === 'web') app.client.config().then((c) => setLogin(!!c.firebase), () => {}); }, []);
  const set = async (k: keyof Settings, v: boolean) => { setProblem(''); try { onSettings((await app.client.settings({ [k]: v })).settings); } catch (x) { setProblem(say(x)); } };
  const [floating, setFloating] = useState(() => !!app.host.ghost?.on()), [voice, setVoiced] = useState(voiceOn), [loop, setLoop] = useState(handsFree);
  const option = (k: keyof Settings, label: string, help: string) => <label class="check"><input type="checkbox" checked={!!settings[k]} onChange={(e) => set(k, e.currentTarget.checked)} /><span>{label}<br /><span class="soft">{help}</span></span></label>;
  const save = async () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(await app.client.exportAccount()); a.download = 'elonext-dados.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); } catch (x) { setProblem(say(x)); } };
  const erase = async () => { try { await app.client.deleteAccount(); await app.store.clear(); await app.offline.clear(); onOut(); } catch (x) { setProblem(say(x)); } };
  return <main><div class="column"><Newer app={app} /><Notice text={problem} onClose={() => setProblem('')} />
    {app.host.name === 'windows' && <><h2>Voz</h2><label class="check"><input type="checkbox" checked={voice} onChange={(e) => { setVoice(e.currentTarget.checked); setVoiced(e.currentTarget.checked); }} /><span>Falar com o ELONEXT<br /><span class="soft">O microfone só abre quando você toca em Falar, ou depois da resposta se você ligar a conversa contínua. A frase vai para a central virar texto e não fica guardada.</span></span></label></>}
    {canSpeak() && (app.host.name === 'windows' || canListen()) && <>{app.host.name !== 'windows' && <h2>Voz</h2>}<label class="check"><input type="checkbox" checked={loop} onChange={(e) => { const on = e.currentTarget.checked; localStorage.setItem('nexus-voice-loop', on ? 'on' : 'off'); setLoop(on); }} /><span>Conversa contínua<br /><span class="soft">Depois de responder em voz alta, o microfone abre de novo sozinho. Para parar, fique em silêncio ou toque em Parar.</span></span></label></>}
    {app.host.ghost && <><h2>GHOST ONE</h2><label class="check"><input type="checkbox" checked={floating} onChange={(e) => { app.host.ghost!.set(e.currentTarget.checked); setFloating(e.currentTarget.checked); }} /><span>Cápsula sobre outros programas<br /><span class="soft">Aparece no alto da tela quando você sai do ELONEXT. Um clique volta para cá.</span></span></label></>}
    {app.host.background && <Behind b={app.host.background} fail={(x) => setProblem(typeof x === 'string' ? x : say(x))} />}
    <h2>Privacidade</h2>{option('sync_conversations', 'Sincronizar conversas', 'Desligado, elas ficam só neste aparelho.')}{option('sync_operations', 'Operações entre aparelhos', 'Você pede em um aparelho e outro executa. O pedido fica guardado por até 30 dias.')}{option('share_default', 'Contribuir com o conhecimento coletivo', 'Perguntas gerais, sem dado pessoal, podem ajudar outras pessoas.')}{option('allow_training_providers', 'Permitir IAs que treinam com o conteúdo', 'Alguns serviços gratuitos usam o que recebem para treinar. Dado pessoal nunca vai para eles.')}<p class="soft">Ao marcar Errada, a pergunta e a resposta vão para revisão, sem dizer de quem são. Com dado pessoal, não vão.</p><p class="soft">Ao usar Falar, alguns navegadores enviam o áudio ao fabricante para transcrever.</p>
    <Manner app={app} settings={settings} onSettings={onSettings} fail={(x) => setProblem(say(x))} />
    <Beta app={app} />
    <h2>Conversas</h2><div class="row"><button onClick={() => onNew()}>Nova conversa</button></div>{app.store.list('conversation').slice(0, 20).map((c) => <div class="card row" key={c.id}><button class="plain grow left" onClick={() => onNew(c.id)}>{c.data.turns?.[0]?.q?.slice(0, 80) ?? 'Conversa'}</button><button class="plain danger" onClick={() => drop(c)}>Apagar</button></div>)}
    <h2>Aparelhos</h2>{!devices && !problem && <Loading />}{devices?.items.map((d) => <div class="card row" key={d.id}><span class="grow">{called(d)}{d.id === devices.current && <span class="soft"> (este)</span>}</span>{d.id !== devices.current && <Sure label="Retirar" ask="Retirar de vez" onYes={() => app.client.removeDevice(d.id).then(load, (x) => setProblem(say(x)))} />}</div>)}<div class="row"><button onClick={() => app.client.link().then((r) => setCode(r.code), (x) => setProblem(say(x)))}>Conectar outro aparelho</button>{code && <strong>{code}</strong>}</div>{code && <p class="soft">Vale por 10 minutos e uma vez só.</p>}
    <Installers app={app} />
    <Moves />
    {login && <><h2>Conta Google</h2><p class="soft">Para recuperar seus dados ao trocar de aparelho.</p><div class="row"><a class="button" href="/entrar">Abrir</a></div></>}
    <h2>Seus dados</h2><div class="row"><button onClick={save}>Baixar tudo</button>{sure ? <><button class="danger" onClick={erase}>Apagar de vez</button><button onClick={() => setSure(false)}>Cancelar</button></> : <button class="danger" onClick={() => setSure(true)}>Apagar conta</button>}</div><About app={app} />{undo()}</div></main>;
}

function Root({ app }: { app: App }) {
  const [view, setView] = useState(location.hash.slice(1)), [settings, setSettings] = useState<Settings | null | undefined>(undefined), [, draw] = useState(0), [sync, setSync] = useState<Outcome['state'] | 'busy'>('ok'), [talk, setTalk] = useState(() => app.store.list('conversation')[0]?.id ?? crypto.randomUUID());
  const run = async () => { setSync('busy'); if (app.store.pending) gesture('sync'); try { const r = await app.store.sync(); setSync(r.state); if (r.state === 'signed-out') setSettings(null); } catch { setSync('error'); } };
  const begin = () => app.client.account().then(async (a) => { const before = localStorage.getItem('nexus-account'); if (before && before !== a.id) await app.store.adopt(); localStorage.setItem('nexus-account', a.id); localStorage.setItem('nexus-settings', JSON.stringify(a.settings)); setSettings(a.settings); void run(); }, (x) => { if (x instanceof NexusError && x.code === 'offline') setSync('offline'); setSettings(x instanceof NexusError && x.code === 'unauthorized' ? null : JSON.parse(localStorage.getItem('nexus-settings') ?? 'null')); });
  // Nem todo sistema avisa que a rede voltou, e a central pode cair sozinha: sem conexão, tenta de novo a cada meio minuto com a tela à vista.
  useEffect(() => { if (sync !== 'offline') return; const t = setInterval(() => { if (!document.hidden) void begin(); }, 30_000); return () => clearInterval(t); }, [sync]);
  useEffect(() => { void begin(); let t = 0; const hash = () => { setView(location.hash.slice(1)); if (location.hash === '#memoria') void run(); }, soon = () => { draw((n) => n + 1); clearTimeout(t); if (app.store.pending) t = window.setTimeout(run, 1500); }, back = () => { if (!document.hidden) void run(); }, cut = () => setSync('offline'); const off = app.store.onChange(soon); addEventListener('hashchange', hash); addEventListener('online', begin); addEventListener('offline', cut); document.addEventListener('visibilitychange', back); return () => { off(); removeEventListener('hashchange', hash); removeEventListener('online', begin); removeEventListener('offline', cut); document.removeEventListener('visibilitychange', back); }; }, []);
  const [rings, setRings] = useState<Ring[]>([]); useEffect(() => { if (!settings) return; const look = () => { const l = app.diary.due(); if (!l.length) return; gesture('reminder'); setRings((o) => [...o, ...l].slice(-5)); for (const r of l) void notify(r.late ? 'Lembrete atrasado' : 'Lembrete', r.text); }; look(); const t = setInterval(look, 10_000); return () => clearInterval(t); }, [!!settings]);
  const title = settings ? VIEWS.find(([v]) => v === view)?.[1] ?? 'Conversa' : ''; useEffect(() => { document.title = title ? `${title} | ELONEXT` : 'ELONEXT'; }, [title]);
  if (settings === undefined) return <main><div class="column"><Loading>Abrindo…</Loading></div></main>; if (!settings) return <Enter app={app} onDone={begin} />;
  const at = VIEWS.some(([v]) => v === view) ? view : 'conversa', change = (s: Settings) => { localStorage.setItem('nexus-settings', JSON.stringify(s)); setSettings(s); };
  return <div class="shell"><header><Brand title={VIEWS.find(([v]) => v === at)![1]} /><span class="soft" role="status">{sync === 'offline' ? 'Sem conexão' : sync === 'busy' ? 'Sincronizando' : sync === 'error' ? 'Não sincronizou' : ''}</span></header>
    {rings.length > 0 && <div class="rings" role="alert">{rings.map((r) => { const gone = () => setRings((l) => l.filter((x) => x !== r)); return <div class="card row" key={r.id + r.at}><span class="grow"><span class="soft">{r.late ? 'Passou da hora, ' : 'Lembrete, '}{sayWhen(r.at)}</span><br />{r.text}</span><button onClick={() => { void app.diary.add(r.text, Date.now() + 600_000); gone(); }}>Daqui a 10 min</button><button class="primary" onClick={gone}>Certo</button></div>; })}</div>}
    {at === 'conversa' ? <Chat key={talk} app={app} settings={settings} id={talk} /> : at === 'pesquisa' ? <Search app={app} /> : at === 'memoria' ? <Memory app={app} /> : <Preferences app={app} settings={settings} onSettings={change} onOut={() => { localStorage.removeItem('nexus-settings'); setSettings(null); }} onNew={(id) => { setTalk(id ?? crypto.randomUUID()); location.hash = 'conversa'; }} />}
    <nav aria-label="Principal">{VIEWS.map(([v, l]) => <a key={v} href={'#' + v} {...(v === at ? { 'aria-current': 'page' as const } : {})}><Icon name={v} />{l}</a>)}</nav></div>;
}
const host = await platform(), client = new NexusClient({ base: host.base, ...(host.token ? { token: host.token } : {}) });
const [store, offline] = await Promise.all([browserKv('memoria').then((k) => Store.open(k, client)), browserKv('respostas').then((k) => Offline.open(k))]);
render(<Root app={{ client, store, offline, host, diary: new Diary(store), ops: new Operations(client) }} />, document.getElementById('app')!);
if (host.name === 'web' && 'serviceWorker' in navigator && import.meta.url.includes('/assets/')) void navigator.serviceWorker.register('/sw.js');
