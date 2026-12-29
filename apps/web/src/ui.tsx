import { blocks, spans } from './markdown.ts';
import { secured } from '@nexus/core';
import { identity, type RobotState } from '@nexus/design';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
const safe = secured(location.href); if (safe) location.replace(safe);   // quem digitou http:// não fica numa página sem cifra
/** Ícone oficial quando houver; até lá, só o texto. */
export const Icon = ({ name }: { name: string }) => identity.icons[name] ? <img src={identity.icons[name]} alt="" width={22} height={22} /> : null;
export const Brand = ({ title }: { title: string }) => <h1>{identity.logo ? <img class="brand" src={identity.logo} alt={title} /> : title}</h1>;
/** Lugar do robô oficial: imagem parada primeiro, 3D só quando a tela está livre, visível e com movimento permitido. */
export function Robot({ state, label }: { state: RobotState; label: string }) {
  const el = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null), text = useRef<HTMLSpanElement>(null), first = useRef(state),  live = useRef<{ state(s: RobotState): void; stop(): void } | null>(null), r = identity.robot;
  useEffect(() => {
    if (!r || matchMedia('(prefers-reduced-motion:reduce)').matches) return; let gone = false;
    const seen = new IntersectionObserver((e) => { if (!e[0]?.isIntersecting) return; seen.disconnect(); setTimeout(() => void r.load().then((m) => { if (!gone && el.current) { live.current = m.mount(el.current); live.current.state(first.current); } }, () => {}), 500); }); seen.observe(el.current!);
    return () => { gone = true; seen.disconnect(); live.current?.stop(); };
  }, []);
  useEffect(() => { first.current = state; live.current?.state(state); }, [state]);
  useLayoutEffect(() => { if (box.current) box.current.style.width = `${44 + (text.current?.offsetWidth ?? 0)}px`; }, [label]);
  /* O leitor de tela já ouve o resultado na conversa; repetir aqui seria ruído. */
  return r ? <div class="robot" ref={box} data-state={state} aria-hidden="true"><span ref={el}><img src={r.poster} alt="" /></span>{label && <span ref={text}>{label}</span>}</div> : null;
}
export const Field = ({ label, children }: { label: string; children: ComponentChildren }) => <label><span class="soft">{label}</span>{children}</label>;
export const formData = (e: Event): Record<string, string> => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget as HTMLFormElement)) as Record<string, string>; };
export const when = (ms: number): string => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
/** Miniatura do Commons: só carrega ao aparecer, sem dizer de onde a pessoa veio. */
export const Picture = ({ url, title }: { url: string; title: string }) => { const f = url.match(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:([^?#]+)$/)?.[1]; return f ? <a href={url} target="_blank" rel="noopener noreferrer"><img class="picture" src={`https://commons.wikimedia.org/wiki/Special:FilePath/${f}?width=320`} alt={title} loading="lazy" decoding="async" referrerpolicy="no-referrer" /></a> : null; };
/** Só http e https viram link, mesmo que a fonte traga outra coisa. */
export const Source = ({ url, children }: { url?: string | undefined; children: ComponentChildren }) => url && /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>;
const Spans = ({ text }: { text: string }) => <>{spans(text).map((s) => s.t === 'a' ? <Source url={s.url}>{s.text}</Source> : s.t ? <s.t>{s.text}</s.t> : s.text)}</>;
/** Resposta com títulos, listas, tabelas e código, montada em elementos: nenhum HTML vindo de fora é interpretado. */
export const Markdown = ({ text }: { text: string }) => <div class="reply">{blocks(text).map((b) => b.t === 'code' ? <pre class="scroll"><code>{b.text}</code></pre> : b.t === 'ul' ? <ul>{b.items.map((i) => <li><Spans text={i} /></li>)}</ul> : b.t === 'ol' ? <ol start={b.start}>{b.items.map((i) => <li><Spans text={i} /></li>)}</ol>
  : b.t === 'table' ? <div class="scroll"><table><thead><tr>{b.head.map((c) => <th><Spans text={c} /></th>)}</tr></thead><tbody>{b.rows.map((r) => <tr>{r.map((c) => <td><Spans text={c} /></td>)}</tr>)}</tbody></table></div> : b.t === 'h' ? <h3><Spans text={b.text} /></h3> : <p><Spans text={b.text} /></p>)}</div>;
