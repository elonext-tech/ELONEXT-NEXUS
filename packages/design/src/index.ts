/**
 * Contrato entre as telas e o design oficial. As telas usam só estes nomes; quando o design aprovado chegar, muda-se este pacote
 * e nada mais (docs/DESIGN_HANDOFF.md). Os valores abaixo são os do sistema Titanium que já existe no ELONEXT AI ULTRA, sem invenção.
 */
export const COLORS = ['bg', 'surface', 'raised', 'line', 'text', 'soft', 'accent', 'onAccent', 'warning', 'danger'] as const;
export type Theme = Record<(typeof COLORS)[number], string>;
export const themes: { dark: Theme; light: Theme } = {
  dark: { bg: '#0C0F12', surface: '#181D20', raised: '#20262A', line: '#343940', text: '#DFE2E5', soft: '#9AA2A9', accent: '#55D6A2', onAccent: '#0C0F12', warning: '#E3A64B', danger: '#E8846E' },
  light: { bg: '#F1F3F4', surface: '#FFFFFF', raised: '#FFFFFF', line: '#D3D8DC', text: '#0C0F12', soft: '#4E565D', accent: '#1F6B55', onAccent: '#FFFFFF', warning: '#8A5A12', danger: '#A8432E' },
};
export const scale = { 'text-xl': '26px', 'text-l': '20px', 'text-m': '16px', 'text-s': '15px', 'text-xs': '12.5px', 'radius-card': '14px', 'radius-control': '10px', target: '48px', gap: '8px', font: 'system-ui, sans-serif', 'motion-touch': '120ms', 'motion-move': '240ms', 'motion-panel': '300ms' };
/** Peças que só o design oficial pode preencher. Vazias, as telas usam texto e o espaço não aparece. */
export interface Identity { status: 'provisório' | 'oficial'; /** Logotipo A */ logo: string | null; /** Família de ícones C, por nome de ação */ icons: Record<string, string>; /** Robô oficial: carregado só depois da tela, e nunca com movimento reduzido */ robot: { poster: string; load(): Promise<{ mount(el: HTMLElement): { state(s: RobotState): void; stop(): void } }> } | null }
export type RobotState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';
export const identity: Identity = { status: 'provisório', logo: null, icons: {}, robot: null };

const vars = (o: Record<string, string>): string => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
export const css = (): string => `:root{color-scheme:dark;${vars(themes.dark)};${vars(scale)}}
@media(prefers-color-scheme:light){:root:not([data-theme=dark]){color-scheme:light;${vars(themes.light)}}}
:root[data-theme=light]{color-scheme:light;${vars(themes.light)}}
@media(prefers-reduced-motion:reduce){:root{--motion-touch:0ms;--motion-move:0ms;--motion-panel:0ms}}
`;
export function contrast(a: string, b: string): number {
  const l = (h: string): number => { const [r, g, b2] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b2; };
  const [x, y] = [l(a), l(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05);
}
