import { normalize } from '@nexus/core';
import type { Command } from '@nexus/sdk-js';
/** Pedidos que só existem no computador. Frase inteira ou nada: o que não casar segue o caminho de sempre. O lado nativo confere de novo com a própria lista. */
const FOLDERS: Array<[RegExp, string]> = [[/^downloads?$|^transferencias$/, 'downloads'], [/^(?:meus )?documentos$/, 'documents'], [/^(?:minhas )?(?:imagens|fotos)$/, 'pictures'], [/^(?:minhas )?musicas?$/, 'music'], [/^(?:meus )?videos$/, 'videos'], [/^(?:area de trabalho|desktop)$/, 'desktop']];
const WINDOW: Array<[RegExp, string]> = [
  [/^(?:(?:coloca|coloque|poe|ponha|bota|move|mova|joga|deixa|manda) )?(?:a |essa |esta )?janela (?:n?[ao] |para [ao] |pra )?(?:lado |metade |canto )?(?:d?[ao] )?esquerd[ao]$/, 'left'],
  [/^(?:(?:coloca|coloque|poe|ponha|bota|move|mova|joga|deixa|manda) )?(?:a |essa |esta )?janela (?:n?[ao] |para [ao] |pra )?(?:lado |metade |canto )?(?:d?[ao] )?direit[ao]$/, 'right'],
  [/^(?:(?:coloca|coloque|poe|ponha|bota|deixa|organiza|organize|divide|divida) )?(?:as )?(?:(?:duas|2) )?(?:ultimas )?janelas lado a lado$|^(?:divide|divida|dividir) a tela$/, 'pair'],
  [/^maximiz(?:a|e|ar) (?:a |essa |esta )?janela$/, 'full'], [/^minimiz(?:a|e|ar) (?:a |essa |esta )?janela$/, 'min'],
  [/^(?:passa|passe|move|mova|manda|joga|leva) (?:a |essa |esta )?janela (?:para|pra|pro) (?:o )?outro monitor$/, 'next'],
  [/^(?:desfaz|desfaca|volta|volte) (?:a janela|as janelas)(?: como estava(?:m)?)?$/, 'undo'],
];
export function desk(q: string): Command | null {
  const n = normalize(q).replace(/[.!?]+$/, '').replace(/^(?:por favor )|(?: por favor)$/g, '').trim(), cmd = (name: string, args: Record<string, unknown>): Command => ({ name, args, confirm: false }); let m;
  if ((m = n.match(/^(?:abr[aei]r?|mostr[ae]r?) (?:a |as |os |minha )?(pasta )?(?:d[aeo]s? )?(.+)$/))) { const f = FOLDERS.find(([r]) => r.test(m![2]!)); if (f && (m[1] || ['downloads', 'documents', 'desktop'].includes(f[1]))) return cmd('open_folder', { folder: f[1] }); }
  if (/^(?:(?:ativa|ative|ativar|liga|ligue|ligar|entra(?: em)?|coloca(?: em| no)?) (?:o )?modo silencioso|modo silencioso|(?:tira|tire|desliga|desligue|corta|corte|silencia|silencie) o som(?: do (?:computador|pc))?|silencia o computador)$/.test(n)) return cmd('mute', { on: true });
  if (/^(?:(?:desativa|desative|desativar|desliga|desligue|desligar|tira|tire|sai|saia) (?:[od]o? )?(?:modo )?silencioso|(?:liga|ligue|ligar|volta|volte|devolve) (?:com )?o som(?: do (?:computador|pc))?)$/.test(n)) return cmd('mute', { on: false });
  const w = WINDOW.find(([r]) => r.test(n)); return w ? cmd('window', { to: w[1] }) : null;
}
