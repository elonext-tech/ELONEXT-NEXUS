import 'virtual:tokens.css';
import type { RobotState } from '@nexus/design';
import { LOOK, mount } from '@nexus/design/ghost';
import { onGesture } from './gestos.ts';
import type { GhostCard } from './platform.ts';
import { told } from './weather.ts';
/** A cápsula sobre os outros programas do computador. Um clique traz a janela principal, arrastar muda de lugar e o botão direito abre as opções. */
const { core, event } = window.__TAURI__!, $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T, ghost = mount(document.querySelector('canvas')!);
type At = [number, number]; interface Mic { muted: boolean; capturing: boolean } interface Space { used: number; total: number }
interface Plan { id: number; items: { name: string; files: number; bytes: number }[]; files: number; bytes: number; kept: number }
const capsule = $('capsule'), panel = $('panel'), mic = $<HTMLButtonElement>('mic'), look = $<HTMLButtonElement>('look'), erase = $<HTMLButtonElement>('erase'), found = $('found'), list = $('list');
const size = (b: number): string => { const [n, u] = b >= 2 ** 30 ? [b / 2 ** 30, 'GB'] : b >= 2 ** 20 ? [b / 2 ** 20, 'MB'] : [b / 1024, 'KB']; return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' ' + u; };
const count = (n: number, one: string, many: string): string => `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`, say = (x: unknown): string => typeof x === 'string' ? x : 'Não deu certo agora. Tente de novo.';

const put = ([x, y]: At): void => { capsule.style.left = x + 'px'; capsule.style.top = y + 'px'; panel.classList.toggle('up', y > 0); };
let muted = false, plan: Plan | null = null, timer = 0, visit = 0;
const forget = (): void => { plan = null; list.hidden = erase.hidden = true; list.replaceChildren(); };
/** Fecha só o desenho: a janela já voltou ao tamanho da cápsula. */
const shut = (): void => { visit++; clearTimeout(timer); panel.hidden = true; capsule.setAttribute('aria-expanded', 'false'); put([0, 0]); forget(); found.textContent = ''; };
const close = async (): Promise<void> => { shut(); await core.invoke('ghost_panel', { open: false }); capsule.focus(); };
const open = async (): Promise<void> => { const at = await core.invoke<At>('ghost_panel', { open: true }); put(at); panel.hidden = false; capsule.setAttribute('aria-expanded', 'true'); mic.focus(); void measure(++visit); };

const part = (s: Space | null): string => s ? `${Math.round(s.used * 100 / s.total)}% de ${size(s.total)}` : 'Sem leitura neste sistema';
async function measure(mine: number): Promise<void> {
  const s = await core.invoke<{ cpu: number | null; memory: Space | null; disk: Space | null }>('system_status').catch(() => null); if (mine !== visit) return;
  $('cpu').textContent = s?.cpu == null ? 'Sem leitura neste sistema' : Math.round(s.cpu) + '%'; $('memory').textContent = part(s?.memory ?? null); $('disk').textContent = part(s?.disk ?? null);
  timer = window.setTimeout(() => void measure(mine), 2000);
}
onGesture((g) => ghost.gesture(g));
const heard = (m: Mic): void => {
  if (m.muted && !muted) ghost.gesture('privacy'); muted = m.muted; mic.setAttribute('aria-pressed', String(muted)); mic.textContent = muted ? 'Ligar microfone' : 'Desligar microfone';
  $('mic-now').textContent = m.capturing ? muted ? 'Desligando o microfone' : 'Ouvindo' : muted ? 'Microfone desligado' : 'O microfone não está em uso';
};
mic.addEventListener('click', () => void core.invoke<Mic>('ghost_mute', { on: !muted }).then(heard, () => { $('mic-now').textContent = 'Não consegui mudar o microfone.'; }));

look.addEventListener('click', async () => {
  const mine = visit; forget(); look.disabled = true; found.textContent = 'Conferindo a pasta temporária';
  try {
    const p = await core.invoke<Plan>('temp_preview'); if (mine !== visit) return;
    const kept = p.kept ? ` ${count(p.kept, 'item fica', 'itens ficam')}: em uso, recente ou sem acesso.` : '';
    found.textContent = (p.files ? `${count(p.files, 'arquivo pode', 'arquivos podem')} sair, ${size(p.bytes)}.` : 'Nada para apagar.') + kept;
    if (!p.files) return;
    list.append(...p.items.map((i) => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span'); a.textContent = a.title = i.name; b.textContent = (i.files > 1 ? count(i.files, 'arquivo', 'arquivos') + ', ' : '') + size(i.bytes); li.append(a, b); return li; }));
    plan = p; list.hidden = erase.hidden = false;
  } catch (x) { if (mine === visit) found.textContent = say(x); } finally { look.disabled = false; }
});
/** A confirmação é uma janela do sistema, aberta pelo lado nativo: esta página não consegue pular. */
erase.addEventListener('click', async () => {
  if (!plan) return; const mine = visit, { id } = plan; look.disabled = erase.disabled = true;
  try {
    const r = await core.invoke<{ files: number; bytes: number; kept: number } | null>('temp_clean', { id }); if (mine !== visit) return;
    found.textContent = r ? `${count(r.files, 'arquivo apagado', 'arquivos apagados')}, ${size(r.bytes)}.` + (r.kept ? ` ${count(r.kept, 'item mudou ou está em uso e ficou', 'itens mudaram ou estão em uso e ficaram')}.` : '') : 'Nada foi apagado.';
  } catch (x) { if (mine === visit) found.textContent = say(x); } finally { look.disabled = erase.disabled = false; if (mine === visit) { forget(); look.focus(); } }
});

// O cartão: a janela principal manda, aqui só se desenha. Nada fica guardado depois que ele fecha.
const card = $('card'), body = $('body'), line = (tag: string, text: string, kind = ''): HTMLElement => { const e = document.createElement(tag); e.textContent = text; e.className = kind; return e; };
let shown: GhostCard | null = null, leave = 0;
const gone = (): void => { clearTimeout(leave); shown = null; card.hidden = true; body.replaceChildren(); $('title').textContent = $('under').textContent = ''; put([0, 0]); };
const settle = (yes: boolean | null): void => { const c = shown; if (!c) return; gone(); void core.invoke('ghost_answer', { id: c.id, yes }); };
/** Resposta para ler vai embora sozinha, mas não enquanto a pessoa está em cima dela; pergunta fica até a decisão. */
const stay = (): void => { clearTimeout(leave); if (shown && !shown.ask) leave = window.setTimeout(() => card.matches(':hover, :focus-within') ? stay() : settle(null), Math.min(30_000, 7000 + body.innerText.length * 45)); };
const draw = ({ card: c, at }: { card: GhostCard; at: At }): void => {
  shut(); gone(); shown = c; put(at); panel.classList.remove('up'); const s = c.weather && told(c.weather);
  $('title').textContent = s ? s.place : c.title; $('under').textContent = s ? s.when : c.under ?? ''; body.className = s ? 'sky' : '';
  body.append(...s ? [line('strong', s.degrees), line('span', `${s.sky}\n${s.range}`), line('span', s.air, 'soft'), line('span', s.hours.join('   ')), line('span', s.source, 'soft')] : [line('p', c.text ?? '')]);
  card.classList.toggle('ask', !!c.ask); $('ask').hidden = !c.ask; $('shut').hidden = !!c.ask; $('yes').textContent = c.ask?.yes ?? ''; $('no').textContent = c.ask?.no ?? ''; card.setAttribute('role', c.ask ? 'alertdialog' : 'region'); card.hidden = false; body.scrollTop = 0; stay();
};
$('yes').addEventListener('click', () => settle(true)); $('no').addEventListener('click', () => settle(false)); $('shut').addEventListener('click', () => settle(null));

let from: At | null = null, dragged = false;
// Depois de arrastar pelo sistema, a página não vê o botão soltar e o próximo toque pode vir só como mousedown.
for (const n of ['pointerdown', 'mousedown'] as const) capsule.addEventListener(n, (e: MouseEvent) => { dragged = false; from = e.button === 0 ? [e.screenX, e.screenY] : null; });
capsule.addEventListener('pointermove', (e) => { if (!from || !(e.buttons & 1) || Math.hypot(e.screenX - from[0], e.screenY - from[1]) < 5) return; from = null; dragged = true; void core.invoke('ghost_drag'); });
capsule.addEventListener('click', (e) => { from = null; if (dragged && e.detail) { dragged = false; return; } dragged = false; void core.invoke('ghost_open'); });
const center = (): void => void core.invoke<At>('ghost_center').then(put);
$('center').addEventListener('click', center); $('close').addEventListener('click', () => void close());
// O passeio só existe no Windows, só quando pedem, e nunca para quem prefere menos movimento.
const stroll = $('stroll'); stroll.hidden = !/Windows/.test(navigator.userAgent) || matchMedia('(prefers-reduced-motion:reduce)').matches;
stroll.addEventListener('click', () => void close().then(() => core.invoke('ghost_stroll')));
addEventListener('contextmenu', (e) => { e.preventDefault(); if (shown) return; if (capsule.contains(e.target as Node)) void (panel.hidden ? open() : close()); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown) settle(shown.ask ? false : null); else if (e.key === 'Escape' && !panel.hidden) void close(); else if (e.key === 'Home' && e.target !== list) { e.preventDefault(); center(); } });

void Promise.all([
  event.listen<{ state: string; level: number }>('ghost', ({ payload: p }) => { if (p.state in LOOK) ghost.state(p.state as RobotState); if (p.level > 0) ghost.level(p.level); }),
  event.listen<Mic>('mic', ({ payload }) => heard(payload)), event.listen('closed', () => { shut(); gone(); }), event.listen<{ card: GhostCard; at: At }>('card', ({ payload }) => draw(payload)), event.listen<At>('inside', ({ payload }) => put(payload)),
]).then(() => core.invoke('ghost_ready'));
