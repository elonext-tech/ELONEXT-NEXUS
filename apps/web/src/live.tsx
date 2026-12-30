import './live.css';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { LOOK } from '@nexus/design/ghost';
import { ago, figures, measured, megabytes, merge, settle, nameOf, pace, time, week, type Account, type Day, type LiveNode, type LiveView, type NodeDetail, type System, type Trace } from './live-data.ts';
import { LiveMap, Mark, SAY, runMark, type Replay } from './live-map.tsx';
import { Loading, Sure } from './ui.tsx';

type Api = <T = any>(method: string, path: string, body?: unknown) => Promise<T>;
const num = (n: number): string => n.toLocaleString('pt-BR'), clockText = (ms: number): string => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), dayText = (d: string): string => d.split('-').reverse().slice(0, 2).join('/');
/** O azul do GHOST ONE pensando: já existe no design, só não tem nome entre as cores das telas. */
document.documentElement.style.setProperty('--orbit', LOOK.thinking.light);

interface Feed { view: LiveView; traces: Trace[]; /** Diferença entre o relógio da central e o deste aparelho. */ skew: number }
/** Lê a central enquanto a área está aberta e a aba à vista. Fora disso, nenhum pedido sai. */
function useFeed(api: Api, fail: (x: unknown) => void): { feed: Feed | undefined; lost: { since: number; why: string } | undefined; retry(): void } {
  const [feed, setFeed] = useState<Feed>(), [lost, setLost] = useState<{ since: number; why: string }>(), again = useRef(() => {});
  useEffect(() => {
    let gone = false, busy = false, timer = 0, seq = 0, failures = 0, active = performance.now(), opened = active, traces: Trace[] = [];
    const next = () => { clearTimeout(timer); if (!gone && !document.hidden) timer = window.setTimeout(read, pace(performance.now() - active, failures, performance.now() - opened)); };
    const read = async () => {
      clearTimeout(timer); if (busy || gone || document.hidden) return; busy = true;
      try {
        const view = await api<LiveView>('GET', 'live?after=' + seq); if (gone) return; failures = 0; setLost(undefined);
        if (view.seq < seq) { seq = 0; traces = []; } else { if (seq && view.traces.length || view.traces.some((t) => t.state === 'running') || view.totals.running) active = performance.now(); seq = view.seq; }   // a central recomeçou a contagem: ler do zero
        traces = settle(merge(traces, view.traces), view.now); setFeed({ view, traces, skew: view.now - Date.now() });
      } catch (x) { if (gone) return; if ((x as { status?: number }).status === 401) return fail(x); failures++; const why = x instanceof Error ? x.message : ''; setLost((was) => ({ since: was?.since ?? Date.now(), why })); } finally { busy = false; }
      next();
    };
    again.current = () => { void read(); }; const seen = () => { if (document.hidden) clearTimeout(timer); else { opened = performance.now(); void read(); } }; document.addEventListener('visibilitychange', seen); void read();
    return () => { gone = true; clearTimeout(timer); document.removeEventListener('visibilitychange', seen); };
  }, []);
  return { feed, lost, retry: () => again.current() };
}

/** Os pontos por onde o pedido passou, na ordem. É o mapa em texto. */
const Way = ({ t, nodes }: { t: Trace; nodes: LiveNode[] }) => <span class="way">{t.hops.length ? t.hops.map((h, i) => <span key={i}>{i > 0 && <i aria-hidden="true">›</i>}<span class={h.state === 'failed' ? 'danger' : ''}>{nameOf(nodes, h.node)}{h.state === 'failed' ? ' (falhou)' : ''}</span>{i < t.hops.length - 1 && <span class="off">, </span>}</span>) : 'Percurso não registrado'}</span>;
const Requests = ({ list, nodes, now, onPick, chosen }: { list: Trace[]; nodes: LiveNode[]; now: number; onPick(t: Trace): void; chosen?: string | undefined }) => <ul class="requests">{list.map((t) => <li key={t.id}><button type="button" aria-pressed={chosen === t.id} onClick={() => onPick(t)}>
  <Mark state={runMark(t.state)} /><span class="grow"><span class="top"><strong>{SAY[runMark(t.state)]}</strong><span class="soft">{t.state === 'running' ? 'começou ' : ''}{ago(now - (t.ended ?? t.at))}{t.ended ? `, levou ${time(t.ended - t.at)}` : ''}</span></span><Way t={t} nodes={nodes} /><span class="soft">{t.id}, {t.platform}</span></span></button></li>)}</ul>;

function Panel({ title, onClose, children }: { title: string; onClose(): void; children: ComponentChildren }) {
  const el = useRef<HTMLDialogElement>(null); useEffect(() => { el.current?.showModal(); }, []);
  return <dialog class="panel" ref={el} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === el.current) el.current?.close(); }}><div class="inside"><div class="row"><h2 class="grow">{title}</h2><button type="button" class="plain" onClick={() => el.current?.close()}>Fechar</button></div>{children}</div></dialog>;
}
/** Pedidos por dia: certos embaixo, falhas em cima. Dia sem registro fica vazio, e o texto diz isso. */
function Days({ days }: { days: Day[] }) {
  const list = week(days), [at, setAt] = useState<number>(), top = Math.max(1, ...list.map((d) => (d.row?.ok ?? 0) + (d.row?.fail ?? 0))), sum = days.reduce((a, d) => a + d.ok + d.fail, 0), bad = days.reduce((a, d) => a + d.fail, 0), on = list[at ?? list.length - 1];
  if (!list.length || !sum) return <p class="soft">Nenhum dia registrado ainda.</p>;
  return <figure class="days"><figcaption class="soft" aria-hidden="true">{on && <>{dayText(on.day)}: {on.row ? `${num(on.row.ok)} certas, ${num(on.row.fail)} com falha, ${num(on.row.tokens)} tokens` : 'sem registro'}</>}</figcaption>
    <div class="bars" role="img" aria-label={`${num(sum)} chamadas em ${list.length} dias, ${num(bad)} com falha`} onPointerLeave={() => setAt(undefined)}>{list.map((d, i) => <div key={d.day} class="bar" data-on={i === (at ?? list.length - 1)} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>{d.row && <>{d.row.fail > 0 && <span class="bad" style={{ height: `${100 * d.row.fail / top}%` }} />}{d.row.ok > 0 && <span class="good" style={{ height: `${100 * d.row.ok / top}%` }} />}</>}</div>)}</div>
    <div class="ends soft" aria-hidden="true"><span>{dayText(list[0]!.day)}</span><span class="key"><i class="good" />Certas<i class="bad" />Com falha</span><span>{dayText(list.at(-1)!.day)}</span></div>
    <details class="check"><summary>Ver em tabela</summary><div class="scroll"><table><thead><tr><th>Dia</th><th>Certas</th><th>Com falha</th><th>Tokens</th></tr></thead><tbody>{list.map((d) => <tr key={d.day}><td>{dayText(d.day)}</td>{d.row ? <><td>{num(d.row.ok)}</td><td>{num(d.row.fail)}</td><td>{num(d.row.tokens)}</td></> : <td colSpan={3}>Sem registro</td>}</tr>)}</tbody></table></div></details></figure>;
}
const Quota = ({ used, limit, label }: { used: number; limit: number; label: string }) => <meter min={0} max={limit || 1} value={Math.min(used, limit || 1)} high={(limit || 1) * 0.8} optimum={0} aria-label={label} />;
function Detail({ id, api, live, now, nodes, onClose, onPick }: { id: string; api: Api; live: LiveNode | undefined; now: number; nodes: LiveNode[]; onClose(): void; onPick(t: Trace): void }) {
  const [d, setD] = useState<NodeDetail>(), [wrong, setWrong] = useState(''), load = () => { setWrong(''); api<NodeDetail>('GET', 'live/' + encodeURIComponent(id)).then(setD, (x) => setWrong(x instanceof Error ? x.message : 'Não foi possível ler o histórico.')); }; useEffect(load, [id]);
  const n = live ?? d?.node; if (!n) return null; const calls = n.ok + n.fail;
  return <Panel title={n.label} onClose={onClose}><p class="state"><Mark state={n.state} /><strong>{SAY[n.state] ?? n.state}</strong></p>{n.detail && <p>{n.detail}</p>}
    <dl class="long"><dt>Em andamento</dt><dd>{num(n.running)}</dd><dt>Última atividade</dt><dd>{n.last_at ? ago(now - n.last_at) : 'não registrada'}</dd><dt>Latência p95</dt><dd>{time(n.p95_ms)}</dd><dt>Chamadas certas</dt><dd>{calls ? num(n.ok) : 'não registrado'}</dd><dt>Chamadas com falha</dt><dd class={n.fail ? 'danger' : ''}>{calls ? `${num(n.fail)} (${(100 * n.fail / calls).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)` : 'não registrado'}</dd><dt>Tokens</dt><dd>{measured(n.tokens)}</dd><dt>Cota usada</dt><dd>{n.limit ? n.used === null ? `não registrado, de ${num(n.limit)}` : `${num(n.used)} de ${num(n.limit)}` : 'sem cota informada'}</dd></dl>
    {n.limit && n.used !== null ? <Quota used={n.used} limit={n.limit} label="Cota usada" /> : null}
    <h3>Chamadas por dia</h3>{wrong ? <p class="row"><span class="warning grow">{wrong}</span><button type="button" onClick={load}>Tentar de novo</button></p> : !d ? <Loading>Lendo o histórico…</Loading> : <><Days days={d.days} />
      {d.models.length > 0 && <><h3>Modelos</h3><dl class="long">{d.models.map((m) => <><dt>{m.id}</dt><dd>{num(m.calls)} {m.calls === 1 ? 'chamada' : 'chamadas'}</dd></>)}</dl></>}
      <h3>Pedidos que passaram por aqui</h3>{d.recent.length ? <Requests list={d.recent} nodes={nodes} now={now} onPick={onPick} /> : <p class="soft">Nenhum pedido recente.</p>}</>}</Panel>;
}
const Steps = ({ t, nodes, now, onReplay, onClose }: { t: Trace; nodes: LiveNode[]; now: number; onReplay(): void; onClose(): void }) => <section class="card chosen" aria-label={'Pedido ' + t.id}><div class="row"><h2 class="grow">Pedido {t.id}</h2>{t.hops.length > 0 && <button type="button" onClick={onReplay}>Ver o percurso</button>}<button type="button" class="plain" onClick={onClose}>Fechar</button></div>
  <p class="state"><Mark state={runMark(t.state)} />{SAY[runMark(t.state)]}, {t.state === 'running' ? 'começou ' : ''}{ago(now - (t.ended ?? t.at))}{t.ended ? `, levou ${time(t.ended - t.at)}` : ''}</p>
  {t.hops.length ? <ol class="steps">{t.hops.map((h, i) => <li key={i} data-state={h.state}><Mark state={runMark(h.state)} /><span class="grow">{nameOf(nodes, h.node)}{h.state !== 'done' && <span class="soft"> {SAY[runMark(h.state)].toLowerCase()}</span>}</span><span class="soft">{h.ms === null ? (h.state === 'running' ? 'em andamento' : 'não registrado') : time(h.ms || 1)}</span></li>)}</ol> : <p class="soft">Percurso não registrado.</p>}<p class="soft">Plataforma: {t.platform}. O conteúdo da conversa não aparece aqui.</p></section>;

const PLACE: Record<string, string> = { android: 'Android', windows: 'Windows', web: 'Navegador', linux: 'Linux', macos: 'macOS' }, ROLE = { working: ['processing', 'Trabalhando'], available: ['available', 'Disponível'], off: ['disconnected', 'Desligado'] } as const;
const OPS: Record<string, string> = { queued: 'na fila', running: 'em curso', waiting: 'esperando a pessoa', paused: 'pausadas' };
/** Papéis, modelos, banco, filas, versões e saúde. Todo número vem dos contadores da central; o que ela não mede não aparece. */
function Whole({ s, nodes, now }: { s: System; nodes: LiveNode[]; now: number }) {
  const models = nodes.filter((n) => n.kind === 'provider' && n.state !== 'disconnected'), locked = nodes.filter((n) => n.detail === 'Bloqueado: pago'), ops = Object.entries(s.queues.operations), list = (rows: Array<[string, string, boolean?]>) => <dl class="long">{rows.map(([k, v, bad]) => <><dt>{k}</dt><dd class={bad ? 'danger' : ''}>{v}</dd></>)}</dl>;
  return <><section class="block"><h2>Papéis da central</h2><p class="soft">Funções que trabalham em cada pedido. O número é quantas vezes cada uma agiu hoje.</p><ul class="roles">{s.roles.map((r) => <li key={r.id}><Mark state={ROLE[r.state][0]} /><span class="grow">{r.label}<span class="soft"> {ROLE[r.state][1].toLowerCase()}{r.working > 1 ? ` em ${num(r.working)}` : ''}</span></span><span>{num(r.today)}</span></li>)}</ul></section>
    <section class="block"><h2>Modelos</h2>{models.length ? <ul class="roles">{models.map((n) => <li key={n.id}><Mark state={n.state} /><span class="grow">{n.label}<span class="soft"> {n.running ? 'respondendo agora' : n.state === 'available' ? n.last_at ? `usado ${ago(now - n.last_at)}` : 'sem uso recente' : SAY[n.state].toLowerCase()}</span></span><span>{num(n.ok)}{n.fail ? <span class="danger">, {num(n.fail)} com falha</span> : ''}</span></li>)}</ul> : <p class="soft">Nenhum modelo ligado.</p>}{locked.length > 0 && <p class="soft">Bloqueado: pago ({locked.map((n) => n.label).join(', ')}).</p>}</section>
    <div class="pair"><section class="block"><h2>Banco</h2>{list([['Linhas gravadas hoje', `${num(s.database.written)} de ${num(s.database.written_limit)}`, s.database.written >= s.database.written_limit * 0.95], ['Linhas lidas hoje', `${num(s.database.read)} de ${num(s.database.read_limit)}`, s.database.read >= s.database.read_limit * 0.95], ['Tamanho', s.database.size ? `${megabytes(s.database.size)} de ${megabytes(s.database.size_limit)}` : 'não registrado'], ['Resposta a esta leitura', time(s.database.answered_ms || 1)]])}</section>
      <section class="block"><h2>Filas</h2>{list([['Pesquisas em curso', num(s.queues.same_question)], ['Operações entre aparelhos', ops.length ? ops.map(([k, n]) => `${num(n)} ${OPS[k] ?? k}`).join(', ') : 'nenhuma'], ['Respostas para revisar', num(s.queues.reviews)], ['Compilações sem assinatura', num(s.queues.builds)], ['Envios abertos', num(s.queues.uploads)]])}</section>
      <section class="block"><h2>Saúde</h2>{list([['Erros hoje', num(s.health.errors), s.health.errors > 0], ['Incidentes em 24 h', num(s.health.incidents_24h)], ['Em descanso', s.health.resting.join(', ') || 'nenhum'], ['Última cópia', s.health.backup ? `${ago(now - s.health.backup.at * 1000)}${s.health.backup.ok ? '' : ', falhou'}` : 'não registrada', !!s.health.backup && !s.health.backup.ok], ['Última manutenção', s.health.maintenance ? dayText(s.health.maintenance) : 'não registrada']])}</section>
      <section class="block"><h2>Aparelhos</h2>{s.platforms.length ? list(s.platforms.map((p) => [PLACE[p.platform] ?? p.platform, `${num(p.active)} hoje, ${num(p.total)} ao todo`])) : <p class="soft">Nenhum aparelho ainda.</p>}</section></div>
    <section class="block"><h2>Versões no ar</h2>{s.versions.length ? <ul class="roles">{s.versions.map((v) => <li key={v.platform + v.channel + v.version_code}><span class="grow">{PLACE[v.platform] ?? v.platform} {v.version_name}<span class="soft"> {v.channel === 'beta' ? 'teste' : 'oficial'}, {megabytes(v.size)}</span></span><span>{num(v.downloads)} {v.downloads === 1 ? 'download' : 'downloads'}</span></li>)}</ul> : <p class="soft">Nenhuma versão publicada.</p>}
      {s.packs.items.length > 0 && <><h3>Pacotes de voz</h3><ul class="roles">{s.packs.items.map((p) => <li key={p.name + p.channel + p.version}><span class="grow">{p.name}<span class="soft"> versão {p.version}, {megabytes(p.size)}</span></span><span>{num(p.downloads)} {p.downloads === 1 ? 'download' : 'downloads'}</span></li>)}</ul><p class="soft">Pedaços entregues hoje: {num(s.packs.reads)} de {num(s.packs.reads_limit)}.</p></>}</section></>;
}

function Accounts({ api, fail }: { api: Api; fail(x: unknown): void }) {
  const [items, setItems] = useState<Account[]>(), [more, setMore] = useState<string>(), [wrong, setWrong] = useState(''), [done, setDone] = useState(''), [busy, setBusy] = useState('');
  const load = (cursor?: string) => api<{ items: Account[]; next_cursor?: string | null }>('GET', 'accounts' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')).then((r) => { setWrong(''); setItems((was) => cursor && was ? [...was, ...r.items.filter((a) => !was.some((b) => b.id === a.id))] : r.items); setMore(r.next_cursor ?? undefined); }, (x) => setWrong(x instanceof Error ? x.message : 'Não foi possível ler as contas.')); useEffect(() => { void load(); }, []);
  const act = async (a: Account, action: 'block' | 'unblock' | 'revoke') => { setBusy(a.id); setDone(''); try { await api('POST', 'accounts/' + encodeURIComponent(a.id), { action }); setItems((was) => was?.map((b) => b.id !== a.id ? b : action === 'revoke' ? { ...b, devices: 0 } : { ...b, blocked: action === 'block' })); setDone(`Conta ${a.id}: ${{ block: 'bloqueada', unblock: 'desbloqueada', revoke: 'acessos encerrados' }[action]}.`); } catch (x) { fail(x); } setBusy(''); };
  return <section class="block"><h2>Contas</h2><p class="soft">Só o código curto, sem nome nem conversa. Bloquear e encerrar acessos pedem a confirmação de administrador. Conta de convite não tem outra forma de entrar: ao encerrar os acessos, os dados dela são apagados.</p><p class="success" role="status">{done}</p>{wrong && <p class="row"><span class="warning grow">{wrong}</span><button type="button" onClick={() => void load()}>Tentar de novo</button></p>}{!items && !wrong && <Loading />}{items && !items.length && <p class="soft">Nenhuma conta ainda.</p>}
    {items && items.length > 0 && <ul class="accounts">{items.map((a) => <li key={a.id} aria-label={'Conta ' + a.id}><div class="grow"><strong>{a.id}</strong> {a.blocked && <span class="danger state"><Mark state="unavailable" />Bloqueada</span>}<p class="soft">{a.devices === 1 ? '1 aparelho' : num(a.devices) + ' aparelhos'}, {a.google ? 'entra com Google' : 'entra com convite'}. Desde {new Date(a.created_at * 1000).toLocaleDateString('pt-BR')}, {a.last_seen_day ? `vista em ${dayText(a.last_seen_day)}` : 'último acesso não registrado'}.</p></div>
      {busy === a.id ? <span class="soft">Aguardando confirmação…</span> : <div class="row"><Sure label="Encerrar acessos" ask={a.google ? 'Encerrar todos' : 'Encerrar e apagar os dados'} onYes={() => void act(a, 'revoke')} />{a.blocked ? <button type="button" onClick={() => void act(a, 'unblock')}>Desbloquear</button> : <Sure label="Bloquear" ask="Bloquear a conta" onYes={() => void act(a, 'block')} />}</div>}</li>)}</ul>}
    {more && <button type="button" onClick={() => void load(more)}>Mostrar mais contas</button>}</section>;
}

export function Live({ api, fail }: { api: Api; fail(x: unknown): void }) {
  const { feed, lost, retry } = useFeed(api, fail), [node, setNode] = useState<string>(), [pick, setPick] = useState<Trace>(), [replay, setReplay] = useState<Replay>(), [playing, setPlaying] = useState([0, 0]), [all, setAll] = useState(false), skew = useRef(0), map = useRef<HTMLElement>(null);
  skew.current = feed?.skew ?? 0; const clock = () => Date.now() + skew.current, gone = lost && <div class="lost" role="alert"><span class="grow">Sem conexão desde {clockText(lost.since)}.{lost.why && !lost.why.startsWith('Sem conexão') && ' ' + lost.why}{feed ? ' O mapa mostra a última leitura.' : ''}</span><button type="button" onClick={retry}>Tentar agora</button></div>;
  if (!feed) return <div class="live">{gone ?? <Loading>Lendo a central…</Loading>}</div>;
  const { view, traces } = feed, now = clock(), running = Math.max(view.totals.running, traces.filter((t) => t.state === 'running').length), chosen = pick && (traces.find((t) => t.id === pick.id) ?? pick), shown = all ? traces : traces.slice(0, 8);
  const choose = (t: Trace, move = true) => { setNode(undefined); setPick(t); if (move && t.hops.length && t.state !== 'running') setReplay({ trace: t, turn: performance.now() }); map.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
  const still = !running && !playing[0];
  return <div class="live" data-quiet={still}>{gone}
    <section ref={map} aria-label="Mapa da NEXUS"><div class="now"><p role="status">{running ? running === 1 ? '1 pedido em andamento' : `${num(running)} pedidos em andamento` : playing[0] ? 'Mostrando pedidos que acabaram há pouco' : 'Sem atividade agora'}</p><p class="soft">{playing[1] ? `Mais ${playing[1]} só na lista. ` : ''}Lido às {new Date(view.now).toLocaleTimeString('pt-BR')}</p></div>
      <LiveMap nodes={view.nodes} traces={traces} clock={clock} online={!lost} chosen={chosen} replay={replay} onNode={setNode} onTrace={(id) => { const t = traces.find((x) => x.id === id); if (t) choose(t, false); }} onPlaying={(n, h) => setPlaying([n, h])} />
      <ul class="legend soft" aria-label="Sinais do mapa">{(['available', 'processing', 'waiting', 'limit', 'unavailable', 'disconnected'] as const).map((s) => <li key={s}><Mark state={s} />{SAY[s]}</li>)}</ul></section>
    {chosen && <Steps t={chosen} nodes={view.nodes} now={now} onReplay={() => choose(chosen)} onClose={() => setPick(undefined)} />}
    {view.alerts.length > 0 && <section class="block"><h2>Cotas perto do fim</h2><ul class="alerts">{view.alerts.map((a) => <li key={a.node + a.label}><span class={(a.level === 'critical' ? 'danger' : 'warning') + ' state'}><Mark state={a.level === 'critical' ? 'unavailable' : 'limit'} />{a.level === 'critical' ? 'Crítico' : 'Atenção'}</span><strong class="grow">{a.label}</strong><span>{num(a.used)} de {num(a.limit)}{a.limit ? ` (${Math.floor(100 * a.used / a.limit)}%)` : ''}</span><Quota used={a.used} limit={a.limit} label={'Cota de ' + a.label} /></li>)}</ul></section>}
    <section class="block"><h2>Números</h2><dl class="figures">{figures(view.totals).map(([k, v, note]) => <div key={k}><dt>{k}{note && <span> ({note})</span>}</dt><dd class={v === 'não registrado' ? 'none' : ''}>{v}</dd></div>)}</dl></section>
    {view.system && <Whole s={view.system} nodes={view.nodes} now={now} />}
    <section class="block"><h2>Últimos pedidos</h2>{traces.length ? <Requests list={shown} nodes={view.nodes} now={now} chosen={chosen?.id} onPick={choose} /> : <p class="soft">Nenhum pedido registrado. O primeiro aparece aqui e no mapa.</p>}{traces.length > 8 && <button type="button" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Mostrar os ${traces.length}`}</button>}</section>
    <Accounts api={api} fail={fail} />
    {node && <Detail key={node} id={node} api={api} live={view.nodes.find((n) => n.id === node)} now={now} nodes={view.nodes} onClose={() => setNode(undefined)} onPick={choose} />}</div>;
}
