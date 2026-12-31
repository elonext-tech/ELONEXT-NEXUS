import { fold, scan as basic, type PrivateKind } from '@nexus/core';
/**
 * O que não pode chegar ao conhecimento de todos, à pesquisa externa, à revisão nem a provedor que treina.
 * Soma às regras comuns, que também rodam nos aplicativos, as formas em que as pessoas escrevem de verdade: espaçado, por extenso, disfarçado,
 * ou sem número nenhum, quando um nome aparece junto de saúde ou intimidade. Na dúvida, não entra.
 */
export type Kind = PrivateKind | 'document' | 'address' | 'plate';
export interface Scan { kinds: Kind[]; personal: boolean; spans: Array<[number, number, Kind]> }

const HIDDEN = /[\u00a0\u00ad\u0300-\u036f\u2000-\u200f\u202f\u2060-\u2064\ufeff\uff01-\uff5e]/;
interface Flat { text: string; fold: string; at(i: number): number }
/** O mesmo texto sem caractere invisível, sem largura dobrada e sem acento, sabendo de onde veio cada letra. */
function flatten(raw: string): Flat {
  let text = raw, at = (i: number): number => i;
  if (HIDDEN.test(raw)) {
    const out: string[] = [], from: number[] = [];
    for (let i = 0; i < raw.length; i++) { const c = raw[i]!; if (/[\u00ad\u0300-\u036f\u200b-\u200f\u2060-\u2064\ufeff]/.test(c)) continue; out.push(/[\uff01-\uff5e]/.test(c) ? String.fromCharCode(c.charCodeAt(0) - 0xfee0) : /[\u00a0\u2000-\u200a\u202f]/.test(c) ? ' ' : c); from.push(i); }
    text = out.join(''); at = (i) => (i < from.length ? from[i]! : raw.length);
  }
  return { text, at, fold: text.replace(/[\u00c0-\u017e]/g, (c) => { const x = fold(c); return x.length === 1 ? x : c; }).replace(/[A-Z]/g, (c) => c.toLowerCase()) };
}

const only = (s: string): string => s.replace(/\D/g, '');
const validCpf = (d: string): boolean => d.length === 11 && basic(d).kinds.includes('cpf'), validCard = (d: string): boolean => /^[3-6]/.test(d) && basic(d).kinds.includes('card');
const DDD = '(?:1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])';
const yearly = (s: string): boolean => /^(?:1\d{3}|20[0-4]\d)\D{1,3}(?:1\d{3}|20[0-4]\d|\d\d)$/.test(s.trim()), money = (s: string): boolean => /^\d{1,3}(?:\.\d{3})+$/.test(s.trim());

const DIGIT: Record<string, string> = { zero: '0', um: '1', uma: '1', dois: '2', duas: '2', tres: '3', quatro: '4', cinco: '5', seis: '6', meia: '6', sete: '7', oito: '8', nove: '9' };
const WORD = `(?:${Object.keys(DIGIT).join('|')})`, GAP = '(?:[ ,.\\-/]+(?:(?:ponto|traco|hifen|barra)[ ,]+)?)';
const NUMBER = `(?:${WORD}|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos)`;
/** Contar até dez não é um telefone. */
const counting = (s: string): boolean => { const d = (s.match(new RegExp(`\\b${WORD}\\b`, 'g')) ?? []).map((w) => Number(DIGIT[w])), step = d[1]! - d[0]!; return Math.abs(step) <= 1 && d.slice(1).every((x, i) => (x - d[i]! + 10) % 10 === (step + 10) % 10); };

const AT = '(?:\\s{0,3}@\\s{0,3}|\\s{0,3}[\\[({<]\\s?(?:arroba|at)\\s?[\\])}>]\\s{0,3}|\\s{1,3}arroba\\s{1,3})', DOT = '(?:\\s{0,2}\\.\\s{0,2}|\\s{0,2}[\\[({<]\\s?(?:ponto|dot)\\s?[\\])}>]\\s{0,2}|\\s{1,3}ponto\\s{1,3})';
const TLD = '(?:com|net|org|br|gov|edu|io|me|info|app|dev|pt)', MAIL = '(?:gmail|hotmail|outlook|yahoo|icloud|uol|bol|live|terra|proton(?:mail)?)';
const STREET = '\\b(?:rua|r\\.|av\\.?|avenida|travessa|tv\\.|alameda|al\\.|estrada|praca|pca\\.?|largo|viela|beco)', PLACE = '(?:\\d{1,2} de [a-z]+|[a-z][a-z. ]{1,40}?)';
/** Sigla técnica seguida de número não é placa. */
const TECH = /^(?:iso|nbr|rfc|rtx|gtx|bmw|lei|ano|cve|iec|mil|amd|sae|din|gpt|art|utc|usb|tam|gol|pec|dec|mp\d)/;

type Rule = [Kind, RegExp, ((value: string, whole: string) => boolean)?];
/** Aplicadas ao texto sem acento e em minúsculas. Havendo grupo, só ele é o dado; o resto é o contexto que o denuncia. */
const RULES: Rule[] = [
  ['cpf', /\bcpf\b[^\d*\n]{0,30}([\d*](?:[ .\-_/]{0,3}[\d*]){4,13})/g, (v) => only(v).length >= 5 && !yearly(v)],
  ['card', /\bcartao\b[^\d\n]{0,25}(\d(?:[ .\-]?\d){12,18})(?!\d)/g], ['card', /(?<!\d)(?<!\d[.,])(\d{4}([ .\-_/]{1,3})\d{4}\2\d{4}\2\d{4})(?!\d)/g, (v) => validCard(only(v))],
  ['card', /\bcvv\b[^\d\n]{0,14}(\d{3,4})\b/g], ['card', /\bcartao\b[^\n]{0,30}?\bfinal[^\d\n]{0,4}(\d{4})\b/g], ['card', /\bfinal (\d{4}) (?:do|no|deste|desse) (?:meu )?cartao\b/g],
  ['phone', new RegExp(`(?<![\\d+])(?<!\\d[.,])((?:\\+?55[ .\\-]?)?\\(?0?${DDD}\\)?[ .\\-]{0,2}9[ .\\-]?\\d{4}[ .\\-]?\\d{4})(?!\\d)`, 'g')],
  ['phone', new RegExp(`(?<!\\d)(?<!\\d[.,])\\(?0?${DDD}\\)?[ .\\-]{1,2}([2-5]\\d{3}[\\-. ]\\d{4})(?!\\d)`, 'g'), (v) => !yearly(v)],
  ['phone', /\b(?:tel|telefone|fone|celular|cel|whats\w*|zap\w*|wpp|lig(?:a|ue|ou)|contato)\b[^\d\n]{0,25}(\d(?:[ .\-]?\d){7,12})(?!\d)/g, (v) => !/^(?:0[358]00|4004|3003)/.test(only(v)) && !yearly(v) && !money(v)],
  ['phone', new RegExp(`\\b(?:cpf|rg|tel|telefone|celular|whats\\w*|zap\\w*|wpp|cartao|pix|conta)\\b[^\\n]{0,12}?\\b(${NUMBER}(?:[ ,.\\-]+(?:e )?${NUMBER}\\b){5,})`, 'g')],
  ['phone', new RegExp(`\\b(${WORD}(?:${GAP}${WORD}\\b){7,})`, 'g'), (v) => !counting(v)],
  ['email', new RegExp(`(?<![\\w.+\\-])[\\w.+\\-]{2,64}${AT}[\\w\\-]{2,63}(?:${DOT}[\\w\\-]{2,30}){0,2}${DOT}${TLD}\\b(?:${DOT}br\\b)?`, 'g')],
  ['email', new RegExp(`(?<![\\w.+\\-])[\\w.+\\-]{2,64}${AT}${MAIL}\\b`, 'g')], ['email', new RegExp(`\\be-?mail\\b[^\\n]{0,12}?\\b([\\w.+\\-]{3,64} (?:em|no) ${MAIL}${DOT}com)\\b`, 'g')],
  ['document', /\b(?:rg|cnh|pis|pasep|nis|nit|cns|sus|ctps|renavam|titulo de eleitor|titulo eleitoral|passaporte|prontuario|matricula)\b[^\d\n]{0,18}?((?:\b[a-z]{2}[ \-]?)?\d[\d.\-/ ]{4,18}[\dx])\b/g, (v) => only(v).length >= 6 && !yearly(v) && !money(v)],
  ['document', /\b(?:agencia|ag\.?)[ :]{1,3}\d{3,5}(?:-\d)?\b[^\n]{0,20}\b(?:conta|c\/c|cc)\b[^\d\n]{0,12}\d{4,}(?:-[\dx])?/g], ['document', /\bconta(?: corrente| poupanca)?[ :]{1,3}(\d{4,}-[\dx])\b/g], ['document', /\bnascid[oa] (?:em|no dia|dia) (\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4})/g],
  ['key', /\bpix\b[^\n]{0,30}?(\d[\d.\- ]{7,}\d|\b[0-9a-f]{32}\b)/g, (v) => !money(v) && !yearly(v)],
  ['secret', /\b(?:senha|password|passe)\b[^.?!\n]{0,40}?[ :=](?=\S*\d)((?=\S*\d\S*\d\S*\d)[^\s?!.,]{4,}|[^\s?!.,]*[@#$%&*][^\s?!.,]*)/g, (v) => !yearly(v)], ['secret', /\bcodigo (?:de verificacao|de seguranca|de acesso|sms|do whats\w*)\b[^\d\n]{0,15}(\d{4,8})\b/g], ['secret', /\bpin (?:d[aeo]\w*|e|eh|:)[^\d\n]{0,10}(\d{4,8})\b/g, (v) => !yearly(v)],
  ['address', new RegExp(`${STREET} ${PLACE}(?:,|\\bno\\.?|\\bn[º°.]|\\bnumero)\\s*(?:n[º°o.]{0,2}\\s*|numero )?\\d{1,5}\\b`, 'g')], ['address', new RegExp(`${STREET} ${PLACE} \\d{1,5}(?=[^\\n]{0,20}\\b(?:ap|apto|apartamento|casa|bloco|fundos|bairro|cep)\\b)`, 'g')],
  ['address', /\bcep\b[^\d\n]{0,10}(\d{2}\.?\d{3}-?\d{3})\b/g], ['address', /(?<![\d\-.])(\d{5}-\d{3})(?![\d\-])/g], ['address', /\b(?:ap|apto|apartamento|casa|bloco|quadra|qd|lote|lt|conjunto|cj)\b\.? (?:\d{1,4}|[a-f])\b(?:[ ,]{1,3}(?:(?:d[aeo]|n[ao]|e) )?(?:ap|apto|apartamento|casa|bloco|quadra|qd|lote|lt|conjunto|cj)\b\.? (?:\d{1,4}|[a-f])\b){1,3}/g, (v) => /\d/.test(v)],
  ['location', /\blat(?:itude)?\b[^\d\n]{0,4}(\d{1,2}[.,]\d{3,}[^\n]{1,20}?\d{1,3}[.,]\d{3,})/g],
  ['plate', /\b([a-z]{3}-?\d[a-j]\d{2})\b/g, (v) => !TECH.test(v)], ['plate', /\b([a-z]{3}-\d{4})\b(?!-)/g, (v) => !TECH.test(v)], ['plate', /\b(?:placa|carro|veiculo|moto|caminhao)\b[^\n]{0,14}?\b([a-z]{3}[ \-]?\d[a-j0-9]\d{2}|(?:[a-z] ){3}\d ?[a-z0-9] ?\d ?\d)\b/g, (v) => !TECH.test(v)],
];
/** Onze algarismos que fecham a conta do CPF, com qualquer separador. As pontas têm de coincidir com as dos grupos digitados. */
function* loose(text: string): Generator<[number, number]> {
  for (const m of text.matchAll(/\d(?:[ .\-_/|,]{0,3}\d){10,40}/g)) {
    const digits = [...m[0].matchAll(/\d/g)].map((d) => m.index + d.index), edge = (i: number): boolean => i <= 0 || i >= digits.length || digits[i]! - digits[i - 1]! > 1;
    for (let i = 0; i + 11 <= digits.length; i++) if (edge(i) && edge(i + 11) && !/\d/.test(text[digits[i]! - 1] ?? '') && !/\d/.test(text[digits[i + 10]! + 1] ?? '') && validCpf(digits.slice(i, i + 11).map((d) => text[d]).join(''))) { yield [digits[i]!, digits[i + 10]! + 1]; i += 10; }
  }
}

/** Expressões públicas que só parecem falar da pessoa. */
const PUBLIC = /\b(?:nossa senhora|pai nosso|minha casa,? minha vida|meu pe de laranja[ -]lima|nosso lar|meu (?:malvado favorito|amigo totoro|inss|gov(?:\.br)?)|minha mae e uma peca|(?:sergio|juiz|senador|ministro|rosangela|deputada) moro|noss[oa] (?:sistema solar|planeta|galaxia|corpo|constituicao|pais|lingua|idioma|atmosfera|lua|sol|universo|cerebro|organismo|estrela)|(?:nota|corda|acorde)(?: de)? mi|mi (?:maior|menor|bemol|sustenido)|my (?:way|heart will go on|chemical romance|little pony|girl))\b/g;
const HEALTH = '(?:hiv|aids|soropositiv\\w*|cancer|carcinoma|tumor\\w*|leucemia|diabet\\w*|depress\\w*|ansiedade|panico|bipolar\\w*|esquizofren\\w*|sifilis|gonorreia|herpes|hpv|clamidia|tuberculose|hepatite|hansen\\w*|epilep\\w*|autis\\w*|tdah|lupus|alzheimer|parkinson|alcoolis\\w*|alcoolatra|viciad\\w*|dependente quimic\\w*|cocaina|crack|maconha|heroina|abort\\w*|gravid\\w*|menstrua\\w*|impoten\\w*|disfuncao eretil|hemorroid\\w*|antidepressiv\\w*|rivotril|clonazepam|fluoxetina|sertralina|insulina|ritalina|remedios?|quimio\\w*|dst|ist|anorex\\w*|bulim\\w*|infertil\\w*|esteril)';
const INTIMATE = '(?:gay|lesbica|bissexual|homossexual|travesti|transexual|garot[ao] de programa|prostitut\\w*|amante|estuprad\\w*|abusad\\w*|agredid\\w*|pres[oa]|presidiari\\w*|falid\\w*|endividad\\w*)';
const FILL = '(?:\\s+(?:um|uma|uns|o|a|os|com|de|do|da|no|muito|ja|mesmo|doente|gravemente|crise|crises|inicio|problemas?|transtorno|sindrome|positivo|para|pra|pro|que|tenho|sou|ontem|hoje|usuari[oa]|vicio|em|por)){0,5}\\s+';
const SELF = new RegExp(`\\b(?:tenho|tive|sou|tomo|tomei|tomando|uso|usei|peguei|fui|fiz|sofro|sofri|descobri|parei|comecei|estava|fiquei|to|tou|testei|contrai|perdi)${FILL}(?:${HEALTH}|${INTIMATE})\\b`);
const ALONE = /\b(?:engravidei|abortei|nasci (?:em|no dia|dia|com)|(?:tentei|quero|vou|penso em|pensei em) me matar|me cortei|perdi (?:o|um|meu) (?:bebe|filho)|me estupr\w+|me abus\w+|(?:tomo|tomei) [^\n?]{0,30}\d+ ?mg|fui (?:diagnosticad|estuprad|demitid|internad|traid|assaltad)[oa]|(?:ganho|recebo|devo) (?:cerca de |uns |so )?(?:r\$ ?\d|\d[\d.,]* ?(?:mil|k|reais|conto))|moro (?:em|na|no|com))\b/;
/** Prenomes comuns no Brasil. Servem para reconhecer uma pessoa mesmo sem maiúscula; nome fora da lista pode passar. */
const NAMES = 'adriana|alessandra|alex|alexandre|aline|amanda|ana|anderson|andre|andrea|andressa|angela|antonia|antonio|arthur|augusto|beatriz|bernardo|bianca|bruna|bruno|caio|camila|carla|carlos|carolina|cecilia|celia|cesar|clara|claudia|claudio|cleber|cristiane|cristina|daniel|daniela|danilo|davi|debora|denise|diego|douglas|edson|eduarda|eduardo|elaine|eliane|elisa|emerson|erica|erick|fabiana|fabiano|fabio|felipe|fernanda|fernando|flavia|flavio|francisca|francisco|gabriel|gabriela|geraldo|gilberto|giovana|giovanna|gisele|guilherme|gustavo|heitor|helena|henrique|igor|isabel|isabela|ivan|jaqueline|jessica|joana|joao|joaquim|jorge|jose|josefa|joyce|julia|juliana|juliano|julio|karina|larissa|laura|leandro|leonardo|leticia|livia|lorena|lucas|lucia|luciana|luciano|luis|luiz|luiza|manoel|manuel|marcela|marcelo|marcia|marcio|marcos|maria|mariana|marina|mario|marta|mateus|matheus|mauricio|mauro|mayara|michele|miguel|monica|murilo|natalia|nathalia|nelson|nicolas|otavio|patricia|paula|paulo|pedro|priscila|rafael|rafaela|raimundo|raquel|regina|renan|renata|renato|ricardo|rita|roberta|roberto|rodrigo|rogerio|ronaldo|rosana|rosangela|samuel|sandra|sara|sebastiao|sergio|severino|silvia|simone|sofia|sonia|suelen|tatiana|tereza|thais|thiago|tiago|valeria|vanessa|vera|veronica|victor|vinicius|vitor|vitoria|viviane|wagner|walter|wellington|wesley|william|yasmin|yuri|ze';
const KIN = '(?:vizinh|coleg|cunhad|sogr|sobrinh|prim|ti|nor|genr|namorad|marid|espos|professor|patra|chef|alun|funcionari)[oae]?';
const AGE = '(?:, \\d{1,3} anos)?,?';
const PERSON = `\\b(?:(?:${NAMES})\\b|(?:[ao]|um|uma|dona|seu) ${KIN}\\b|dona\\b)(?: (?:d[aeo]s? )?[a-z0-9]{1,20}\\.?){0,4}?${AGE}`;
const FACT = `(?:(?:tem|ta|esta|usa|toma|fez|pegou|sofre|contraiu|testou|foi diagnosticad[oa]|trabalha como|e)${FILL}(?:${HEALTH}|${INTIMATE})\\b|(?:e|foi) ${INTIMATE}\\b|(?:engravidou|abortou)\\b|trai(?:u)? (?:a|o) (?:espos|marid|mulher|namorad|noiv)|deve\\b[^\\n?]{0,15}(?:\\bbanco|\\breais|\\bmil\\b|agiota|r\\$)|faz tratamento (?:pra|para|de|contra)|foi internad[oa]|abusou d|bate n[ao] (?:mulher|filh|espos|namorad|mae))`;
const THIRD = new RegExp(`${PERSON} ${FACT}`);
/** Nome fora da lista: duas palavras com maiúscula, desde que não sejam lugar nem instituição. */
const WRITTEN = /(?<!\p{L})\p{Lu}\p{Ll}+(?: (?:d[aeo]s? )?\p{Lu}\p{Ll}+){1,4}/gu, FACTS = new RegExp(`^${AGE} ${FACT}`);
const PUBLIC_NAME = /^(?:sao|santa|santo|minas|rio|porto|belo|nova|novo|estados|mato|espirito|distrito|reino|coreia|africa|america|asia|arabia|costa|campo|serra|ministerio|hospital|instituto|universidade|organizacao|coca|casa|governo|banco|farmacia|santander|faculdade|projeto|programa|constituicao)\b/;
const RECORD = new RegExp(`\\b(?:laudo|prontuario|biopsia|atestado|receita medica|exames?|diagnostico)\\b(?: medic[oa])? (?:de [a-z]{2,15} )?(?:d[aeo] )?(?:paciente )?(?:\\b(?:${NAMES}))\\b`);

const spansOf = (f: Flat): Array<[number, number, Kind]> => {
  const out: Array<[number, number, Kind]> = [], add = (a: number, b: number, k: Kind): void => { out.push([f.at(a), f.at(b - 1) + 1, k]); }, common = basic(f.text);
  // As regras comuns dão os trechos sem dizer de que tipo são; o tipo só serve para separar endereço e placa, que elas não procuram.
  common.spans.forEach(([a, b]) => { const s = f.text.slice(a, b); if (/^97[89](?:\D?\d){10}$/.test(s) || /^(?:senha|password|pin|token|cvv)\s*e\s+[\p{L}]+\W*$/iu.test(s)) return; add(a, b, basic(s).kinds[0] ?? common.kinds[0]!); });
  // Credenciais modernas e chaves privadas, inclusive um bloco ainda incompleto.
  for (const re of [/-----BEGIN(?: [A-Z0-9]+){0,5} PRIVATE KEY-----[\s\S]*?(?:-----END(?: [A-Z0-9]+){0,5} PRIVATE KEY-----|$)/gi, /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, /\b(?:gh[usr]_|glpat-|npm_|sk_live_|rk_live_|sb_secret_|nx[dap]_|xox[rs]-)[A-Za-z0-9_-]{16,}/g, /\bBearer[ \t]+[A-Za-z0-9._~+/-]{16,}={0,2}/gi]) for (const m of f.text.matchAll(re)) add(m.index, m.index + m[0].length, 'secret');
  for (const [a, b] of loose(f.text)) add(a, b, 'cpf');
  for (const [kind, re, ok] of RULES) for (const m of f.fold.matchAll(re)) { const v = m[1] ?? m[0]; if (ok && !ok(v, m[0])) continue; const at = m.index + (m[1] === undefined ? 0 : m[0].lastIndexOf(v)); add(at, at + v.length, kind); }
  return out;
};
const intimate = (f: Flat): boolean => { const t = f.fold; return SELF.test(t) || ALONE.test(t) || THIRD.test(t) || RECORD.test(t) || [...f.text.matchAll(WRITTEN)].some((m) => { const n = f.fold.slice(m.index, m.index + m[0].length); return !PUBLIC_NAME.test(n) && FACTS.test(f.fold.slice(m.index + m[0].length)); }); };
const aboutSomeone = (f: Flat): boolean => basic(f.fold.replace(PUBLIC, ' ')).personal || intimate(f);

const ofRecord = (k: Kind): boolean => k === 'address' || k === 'plate' || k === 'document';

export function scan(raw: string): Scan { const f = flatten(raw), spans = spansOf(f); return { kinds: [...new Set(spans.map((s) => s[2]))], personal: aboutSomeone(f), spans }; }
/** Só os trechos de senha, chave e cartão, sem a leitura de quem fala de quem: roda várias vezes durante uma resposta. */
export const credentials = (raw: string): Array<[number, number]> => spansOf(flatten(raw)).filter((s) => s[2] === 'secret' || s[2] === 'card').map(([a, b]) => [a, b]);
/** Para o modelo, endereço e placa ficam: a pessoa pode estar pedindo uma carta com eles. O que é guardado usa {@code all}. */
export function redact(raw: string, all = false): string {
  const spans = spansOf(flatten(raw)).filter((s) => all || s[2] !== 'address' && s[2] !== 'plate').sort((a, b) => a[0] - b[0]); let out = '', at = 0;
  for (const [s, e] of spans) { if (s >= at) out += raw.slice(at, s) + '[removido]'; at = Math.max(at, e); } return out + raw.slice(at);
}
/** Só vira conhecimento coletivo o que não tem dado privado nem fala de alguém em particular. */
export const shareable = (raw: string): boolean => { const s = scan(raw); return !s.kinds.length && !s.personal; };
/** Comentário de quem avaliou: sem identificador, e fora por inteiro quando conta a saúde ou a intimidade de alguém. */
export const note = (raw: string | null | undefined): string | null => (raw && !intimate(flatten(raw)) ? redact(raw, true).slice(0, 1000) : null);
/** Texto escrito a partir de fonte pública: endereço e data que estão nela podem aparecer. */
export const publishable = (raw: string): boolean => { const s = scan(raw); return !s.personal && s.kinds.every(ofRecord); };
/** Artigo publicado traz endereço de museu e data de nascimento: só o que nunca é público o segura. */
export const exposed = (raw: string): boolean => spansOf(flatten(raw)).some((s) => !ofRecord(s[2]));
