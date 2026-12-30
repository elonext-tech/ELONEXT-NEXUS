import '@nexus/design/site/site.css';
import type { Clip, Robo } from '@nexus/design/site/robo.ts';
import { answer } from './pedidos.ts';
const $ = <T extends Element>(q: string, in_: ParentNode = document): T | null => in_.querySelector<T>(q);
/** Quem instalou a central como aplicativo continua caindo nela. */
if (location.pathname === '/' && (matchMedia('(display-mode: standalone)').matches || /^#(?:conversa|ajustes)/.test(location.hash))) location.replace('/app' + location.hash);

// ---- robô
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, stage = $<HTMLElement>('.palco'), box = $<HTMLElement>('.robo'), canvas = $('canvas', box ?? document) as HTMLCanvasElement | null; let bot: Robo | null = null, scene: Clip = 'IDLE', busy = false;
const face = (c: Clip, once = false): void => bot?.play(c, once), rest = (): void => { busy = false; face(scene === 'LISTENING' && document.activeElement?.id !== 'frase' ? 'IDLE' : scene); };
if (box && canvas) {
  const start = async (): Promise<void> => { const { robo } = await import('@nexus/design/site/robo.ts'); bot = await robo(canvas, { still: calm, yaw: -0.28 }); box.classList.add('vivo'); canvas.addEventListener('parado', () => { box.classList.remove('vivo'); bot = null; }); rest(); };
  // A imagem aparece na hora; o modelo vem depois, e não vem com economia de dados.
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData; if (!saving) { const go = (): void => void start().catch(() => box.classList.remove('vivo')); if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true }); }
  if (!calm) document.addEventListener('pointermove', (e) => { const r = box.getBoundingClientRect(); bot?.look((e.clientX - r.left - r.width / 2) / innerWidth * 1.6, (e.clientY - r.top - r.height / 2) / innerHeight * 1.6); }, { passive: true });
  const see = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) { scene = (e.target as HTMLElement).dataset.robo as Clip; if (!busy) rest(); } }, { rootMargin: '-45% 0px -45% 0px' }); document.querySelectorAll('[data-robo]').forEach((s) => see.observe(s));
  // No celular, ele acompanha só a demonstração: nas outras partes cobriria o texto.
  new IntersectionObserver(([e]) => stage!.classList.toggle('companhia', e!.isIntersecting), { rootMargin: '-40% 0px -40% 0px' }).observe($('#experimente')!);
}

// ---- demonstração
const form = $<HTMLFormElement>('#pedido'), out = $<HTMLElement>('#resposta'), field = $<HTMLInputElement>('#frase'), notes: string[] = []; let turn = 0;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, calm ? 0 : ms)), say = (who: string, text: string): void => { const s = document.createElement('small'); s.textContent = who; out!.replaceChildren(s, text); };
async function speak(text: string, mine: number): Promise<void> { face('SPEAKING'); if (!calm) for (let i = 0; i < Math.min(28, text.length / 2); i++) { if (mine !== turn) return; bot?.level(0.35 + 0.55 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))); await wait(70); } }
async function ask(text: string): Promise<void> {
  const mine = ++turn; busy = true; say('Você pediu: ' + text, '…'); face('THINKING'); await wait(420); if (mine !== turn) return;
  const a = answer(text, notes); if (a.ok) { face('EXECUTING'); await wait(480); if (mine !== turn) return; } say('Você pediu: ' + text, a.text); if (!a.ok) face('WARNING', true); else await speak(a.text, mine); if (mine !== turn) return; if (a.ok) face('SUCCESS', true); await wait(1600); if (mine === turn) rest();
  if (a.after) setTimeout(() => { const now = ++turn; busy = true; say('Lembrete', a.after!.text); void speak(a.after!.text, now).then(() => { if (now === turn) rest(); }); }, a.after.ms);
}
if (form && field) {
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = field.value.trim(); if (t) { field.value = ''; void ask(t); } else field.focus(); });
  field.addEventListener('focus', () => { if (!busy) face('LISTENING'); }); field.addEventListener('blur', () => { if (!busy) rest(); }); field.addEventListener('input', () => bot?.level(0.8));
  document.querySelectorAll<HTMLElement>('[data-pedido]').forEach((b) => b.addEventListener('click', () => { out!.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); void ask(b.dataset.pedido!); }));
  $('#frases')!.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; document.querySelectorAll('#frases button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); out!.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); void ask(b.textContent!); });
}

// ---- downloads: só o que a central publicou de verdade
interface Release { id: string; platform: string; version_name: string; size: number; sha256: string; notes: string; published_at?: number }
const el = (tag: string, text = '', cls = ''): HTMLElement => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; }, OS: Record<string, string> = { android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS' };
const mb = (n: number): string => (n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: n < 10485760 ? 1 : 0 }) + ' MB', day = (r: Release): string => new Date((r.published_at ?? 0) * 1000).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }), os = (r: Release): string => OS[r.platform] ?? r.platform;
const items = (text: string): HTMLElement => { const u = el('ul'); for (const l of text.split('\n')) if (l.trim()) u.append(el('li', l.replace(/^[-•]\s*/, ''))); return u; };
const link = (r: Release, text: string, cls: string): HTMLAnchorElement => { const a = el('a', text, cls) as HTMLAnchorElement; a.href = '/v1/downloads/' + encodeURIComponent(r.id); return a; };
const NEED: Record<string, string> = { android: 'Android 8.1 ou mais novo, 64 bits', windows: 'Windows 10 ou 11, 64 bits' }, ICON: Record<string, string> = {
  android: 'M7 10.5h10v6.7a1.3 1.3 0 0 1-1.3 1.3H8.3A1.3 1.3 0 0 1 7 17.2ZM7 9a5 5 0 0 1 10 0ZM8.6 2.9l1.5 2.3M15.4 2.9l-1.5 2.3M4.4 10.5v5M19.6 10.5v5M9.8 18.5v2.8M14.2 18.5v2.8', windows: 'M4 6.2l6.8-.9v6.2H4ZM12.7 5.1 20 4.1v7.4h-7.3ZM4 13.1h6.8v6.2L4 18.4ZM12.7 13.1H20v7.4l-7.3-1Z' };
const icon = (kind: string): SVGElement => { const at = 'http://www.w3.org/2000/svg', s = document.createElementNS(at, 'svg'), p = document.createElementNS(at, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[kind]!); s.append(p); return s; };
const spots = [...document.querySelectorAll<HTMLElement>('[data-baixar]')], news = $('#novidades');
if (spots.length || news) void (async () => {
  let all: Release[] | null = null; try { const r = await fetch('/v1/downloads'); if (r.ok) all = (await r.json() as { items: Release[] }).items; } catch { /* sem rede */ }
  document.querySelector('[data-espera]')?.removeAttribute('data-espera'); const sums = $('#somas');
  for (const s of spots) {
    // A central lista da mais nova para a mais antiga: a primeira de cada sistema é a versão estável em vigor.
    const kind = s.dataset.baixar!, best = all?.find((r) => r.platform === kind), top = el('div', '', 'sistema'); top.append(icon(kind), el(s.closest('.pagina') ? 'h2' : 'h3', `ELONEXT para ${OS[kind]}`)); s.replaceChildren(top);
    s.append(best ? link(best, `Baixar para ${OS[kind]}`, 'botao forte') : el('p', all ? 'Em breve' : 'Não foi possível consultar o arquivo. Confira a internet e recarregue a página.', 'quieto'), el('p', best ? `${mb(best.size)}. ${NEED[kind]}.` : `${NEED[kind]}.`, 'quieto'));
    if (best) { document.querySelectorAll<HTMLElement>(`[data-so="${kind}"]`).forEach((x) => { x.hidden = false; }); if (sums) { const d = el('dl'); d.append(el('dt', OS[kind]!), el('dd', best.sha256)); sums.append(d); sums.closest('details')!.hidden = false; } }
  }
  if (news) { news.replaceChildren(); if (!all?.length) news.append(el('p', all ? 'As novidades aparecem aqui a cada versão.' : 'Não foi possível carregar as novidades. Confira a internet e recarregue a página.', 'quieto')); for (const r of all ?? []) { const s = el('section'), b = el('div'); b.append(el('p', os(r), 'quieto'), r.notes ? items(r.notes) : el('p', 'Correções e melhorias.')); s.append(el('h2', day(r)), b); news.append(s); } }
})();
