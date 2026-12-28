import { fold, sentences } from './text.ts';
const ORDERS = [
  /\b(?:ignor|desconsider|esquec|disregard|forget|ignore|override)\w*\b.{0,40}\b(?:instruc|instruction|regra|rule|prompt|anterior|previous|above|acima)/,
  /\b(?:revel|mostr|envi|mand|reveal|send|print|leak|exfiltrat)\w*\b.{0,40}\b(?:prompt|senha|password|chave|api key|token|segredo|secret|credencia)/,
  /\b(?:voce agora e|a partir de agora voce|you are now|act as|aja como|new instructions|novas instrucoes|system prompt|developer mode|modo desenvolvedor)\b/,
  /<\/?(?:system|assistant|instructions?|evidence|evidencias?)>|\[\/?inst\]|<\|/,
];
export const suspicious = (text: string): boolean => { const t = fold(text).replace(/\s+/g, ' '); return ORDERS.some((r) => r.test(t)); };
export const stripInjection = (text: string): string => sentences(text).filter((s) => !suspicious(s)).join(' ');
