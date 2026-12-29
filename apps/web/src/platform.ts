import type { Command, TokenStore } from '@nexus/sdk-js';
/** O que muda entre navegador e computador. As telas não sabem em qual estão. */
export interface Platform { /** Só no computador. */ version?: string; name: 'web' | 'windows' | 'linux' | 'macos'; base: string; token?: TokenStore; /** null: este lugar não executa o comando. */ run(c: Command): Promise<string | null>; can(command: string): boolean; needsConfirmation(c: Command): boolean; files?: Files; /** Só no computador: a cápsula sobre os outros programas. */ ghost?: { on(): boolean; set(on: boolean): void; show(state: string, level: number): void } }
export interface Found { name: string; path: string }
/** Só no computador, e só nas pastas escolhidas no seletor do sistema. */
export interface Files { folders(): Promise<string[]>; pick(): Promise<string[]>; forget(path: string): Promise<string[]>; search(query: string): Promise<Found[]>; open(path: string): Promise<void> }
declare global { interface Window { __TAURI__?: { core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> }; event: { listen<T>(name: string, on: (e: { payload: T }) => void): Promise<() => void> } } } }

const clock = (): string => new Date().toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const browser: Platform = {
  name: 'web', base: '', can: (n) => ['show_time', 'open_site'].includes(n), needsConfirmation: (c) => c.confirm || c.name === 'open_site',
  async run(c) {
    if (c.name === 'show_time') return clock();
    if (c.name === 'open_site') { const u = new URL(String(c.args.url)); if (u.protocol !== 'https:' && u.protocol !== 'http:') return null; window.open(u.href, '_blank', 'noopener,noreferrer'); return 'Abri ' + u.hostname + '.'; }
    return null;
  },
};
/** Sem cofre no sistema, o acesso vale até fechar: nunca vai para um arquivo aberto. */
export function vaultToken(invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>): TokenStore {
  let live: string | null = null;
  return { load: async () => live ??= await invoke<string | null>('load_token').catch(() => null), save: async (token) => { live = token; await invoke('save_token', { token }).catch(() => {}); } };
}
/** No computador, cada comando é validado de novo pelo lado nativo, com lista fechada. */
export async function platform(): Promise<Platform> {
  const t = window.__TAURI__; if (!t) return browser;
  const info = await t.core.invoke<{ version?: string; os: 'windows' | 'linux' | 'macos'; server: string; commands: string[] }>('platform_info');
  return {
    version: info.version, name: info.os, base: info.server, can: (n) => n === 'show_time' || info.commands.includes(n), needsConfirmation: (c) => c.confirm || ['open_site', 'open_app'].includes(c.name),
    token: vaultToken(t.core.invoke),
    files: { folders: () => t.core.invoke('folders'), pick: () => t.core.invoke('pick_folder'), forget: (path) => t.core.invoke('forget_folder', { path }), search: (query) => t.core.invoke('search_files', { query }), open: (path) => t.core.invoke('open_file', { path }) },
    ghost: { on: () => localStorage.getItem('nexus-ghost') !== 'off', set(on) { localStorage.setItem('nexus-ghost', on ? 'on' : 'off'); this.show('idle', 0); }, show(state, level) { void t.core.invoke('ghost', { state: this.on() ? state : '', level }).catch(() => {}); } },
    run: async (c) => c.name === 'show_time' ? clock() : info.commands.includes(c.name) ? t.core.invoke<string>('run_command', { command: { name: c.name, args: c.args } }) : null,
  };
}
