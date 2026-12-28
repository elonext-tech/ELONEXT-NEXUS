/** Leitura do Markdown que os modelos escrevem. Devolve dados, nunca HTML: quem desenha cria os elementos, e o texto continua sendo texto. */
export type Block = { t: 'p' | 'h' | 'code'; text: string } | { t: 'ul'; items: string[] } | { t: 'ol'; start: number; items: string[] } | { t: 'table'; head: string[]; rows: string[][] };
export interface Span { t: '' | 'strong' | 'em' | 'code' | 'a'; text: string; url?: string }
const cells = (l: string): string[] => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()), RULE = /^\|?[ :|-]*-[ :|-]*$/;
export function blocks(text: string): Block[] {
  const out: Block[] = [], lines = text.slice(0, 20_000).split('\n'); let para: string[] = []; const flush = (): void => { if (para.length) out.push({ t: 'p', text: para.join('\n') }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!, s = l.trim(); let m: RegExpMatchArray | null;
    if (!s) { flush(); continue; }
    if (s.startsWith('```')) { flush(); const code: string[] = []; while (++i < lines.length && !lines[i]!.trim().startsWith('```')) code.push(lines[i]!); out.push({ t: 'code', text: code.join('\n') }); continue; }
    if ((m = s.match(/^#{1,6} (.+)$/))) { flush(); out.push({ t: 'h', text: m[1]!.trim() }); continue; }
    if ((m = s.match(/^(?:[-*+•]|(\d{1,3})[.)]) (.+)$/))) {
      const n = m[1], text = m[2]!.trim(), last = out.at(-1), join = !para.length && last?.t === (n ? 'ol' : 'ul') && lines[i - 1]?.trim(); flush();
      if (join) (last as { items: string[] }).items.push(text); else out.push(n ? { t: 'ol', start: Number(n), items: [text] } : { t: 'ul', items: [text] }); continue;
    }
    if (s.startsWith('|') && RULE.test(lines[i + 1]?.trim() ?? '')) { flush(); const head = cells(s), rows: string[][] = []; i++; while (lines[i + 1]?.trim().startsWith('|')) rows.push(cells(lines[++i]!)); out.push({ t: 'table', head, rows }); continue; }
    para.push(s);
  }
  flush(); return out;
}
/** Só https vira link. Nada fica pendente: marca sem par é texto. */
const MARK = /`([^`\n]{1,500})`|\*\*(?=\S)([^*\n]{1,500})(?<=\S)\*\*|(?<![\w*])\*(?=\S)([^*\n]{1,500})(?<=\S)\*(?![\w*])|(?<!!)\[([^[\]\n]{1,300})\]\((https:\/\/[^\s()]{1,500})\)/g;
export function spans(text: string): Span[] {
  const out: Span[] = []; let at = 0;
  for (const m of text.matchAll(MARK)) { if (m.index > at) out.push({ t: '', text: text.slice(at, m.index) }); at = m.index + m[0].length; out.push(m[1] !== undefined ? { t: 'code', text: m[1] } : m[2] !== undefined ? { t: 'strong', text: m[2] } : m[3] !== undefined ? { t: 'em', text: m[3] } : { t: 'a', text: m[4]!, url: m[5]! }); }
  if (at < text.length) out.push({ t: '', text: text.slice(at) }); return out;
}
