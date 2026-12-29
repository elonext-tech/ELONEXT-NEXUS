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
  $('#frases')!.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; document.querySelectorAll('#frases button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); out!.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); void ask(b.textContent!); });
}

// ---- downloads: só o que a central publicou de verdade
interface Release { id: string; platform: string; version_name: string; size: number; sha256: string; cert_sha256?: string; notes: string; published_at?: number }
const el = (tag: string, text = '', cls = ''): HTMLElement => { const x = document.createElement(tag); x.textContent = text; if (cls) x.className = cls; return x; }, OS: Record<string, string> = { android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS' };
const mb = (n: number): string => (n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: n < 10485760 ? 1 : 0 }) + ' MB', day = (r: Release): string => new Date((r.published_at ?? 0) * 1000).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }), os = (r: Release): string => OS[r.platform] ?? r.platform;
/** Número de versão e somas interessam a poucos: ficam recolhidos. */
const facts = (r: Release): HTMLElement => { const d = el('dl'); for (const [k, v] of [['Versão', r.version_name], ['SHA-256', r.sha256], ['Certificado', r.cert_sha256]]) if (v) d.append(el('dt', k), el('dd', v)); return d; }, check = (r: Release): HTMLElement => { const d = el('details'), b = el('div'); b.append(facts(r)); d.append(el('summary', 'Conferir o arquivo'), b); return d; };
const items = (text: string): HTMLElement => { const u = el('ul'); for (const l of text.split('\n')) if (l.trim()) u.append(el('li', l.replace(/^[-•]\s*/, ''))); return u; };
const link = (r: Release, text: string, cls: string): HTMLAnchorElement => { const a = el('a', text, cls) as HTMLAnchorElement; a.href = '/v1/downloads/' + encodeURIComponent(r.id); return a; };
const spots = [...document.querySelectorAll<HTMLElement>('[data-baixar]')], past = $('#historico'), news = $('#novidades');
if (spots.length || past || news) void (async () => {
  let all: Release[] | null = null; try { const r = await fetch('/v1/downloads'); if (r.ok) all = (await r.json() as { items: Release[] }).items; } catch { /* sem rede */ }
  document.querySelector('[data-espera]')?.removeAttribute('data-espera');
  for (const s of spots) {
    const kind = s.dataset.baixar!, best = all?.find((r) => r.platform === kind);
    s.replaceChildren(el(s.closest('.pagina') ? 'h2' : 'h3', OS[kind]!)); if (!best) { s.append(el('p', all ? `Ainda não há versão oficial para ${OS[kind]}. Quando for publicada, o botão de baixar aparece aqui.` : 'Não foi possível consultar os arquivos. Confira a internet e recarregue a página.', 'quieto')); continue; }
    s.append(link(best, `Baixar para ${OS[kind]}`, 'botao forte'), el('p', `${mb(best.size)}. Publicado em ${day(best)}.`, 'quieto')); if ('completo' in s.dataset) s.append(check(best));
  }
  if (past) { const old = (all ?? []).filter((r, i, l) => l.findIndex((x) => x.platform === r.platform) !== i); past.closest('section')!.hidden = !old.length; for (const r of old) { const d = el('details'), b = el('div'); b.append(facts(r), link(r, 'Baixar este arquivo', 'botao')); d.append(el('summary', `${os(r)}, ${day(r)}`), b); past.append(d); } }
  if (news) { news.replaceChildren(); if (!all?.length) news.append(el('p', all ? 'Ainda não há versão publicada. As novidades aparecem aqui junto com a primeira.' : 'Não foi possível carregar as novidades. Confira a internet e recarregue a página.', 'quieto')); for (const r of all ?? []) { const s = el('section'), b = el('div'); b.append(el('p', os(r), 'quieto'), r.notes ? items(r.notes) : el('p', 'Correções e melhorias.')); s.append(el('h2', day(r)), b); news.append(s); } }
})();
