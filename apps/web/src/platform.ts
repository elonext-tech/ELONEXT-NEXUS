import type { Command, TokenStore } from '@nexus/sdk-js';
/** O que muda entre navegador e computador. As telas não sabem em qual estão. */
export interface Platform { name: 'web' | 'windows' | 'linux' | 'macos'; base: string; token?: TokenStore; /** null: este lugar não executa o comando. */ run(c: Command): Promise<string | null>; needsConfirmation(c: Command): boolean }
declare global { interface Window { __TAURI__?: { core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> } } } }

const clock = (): string => new Date().toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const browser: Platform = {
  name: 'web', base: '', needsConfirmation: (c) => c.confirm || c.name === 'open_site',
  async run(c) {
    if (c.name === 'show_time') return clock();
    if (c.name === 'open_site') { const u = new URL(String(c.args.url)); if (u.protocol !== 'https:' && u.protocol !== 'http:') return null; window.open(u.href, '_blank', 'noopener,noreferrer'); return 'Abri ' + u.hostname + '.'; }
    return null;
  },
};
/** No computador, cada comando é validado de novo pelo lado nativo, com lista fechada. */
export async function platform(): Promise<Platform> {
  const t = window.__TAURI__; if (!t) return browser;
  const info = await t.core.invoke<{ os: 'windows' | 'linux' | 'macos'; server: string; commands: string[] }>('platform_info');
  return {
    name: info.os, base: info.server, needsConfirmation: (c) => c.confirm || ['open_site', 'open_app'].includes(c.name),
    token: { load: () => t.core.invoke<string | null>('load_token'), save: (token) => t.core.invoke('save_token', { token }) },
    run: async (c) => c.name === 'show_time' ? clock() : info.commands.includes(c.name) ? t.core.invoke<string>('run_command', { command: { name: c.name, args: c.args } }) : null,
  };
}
