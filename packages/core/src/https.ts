/** Endereço https equivalente, quando a visita chegou sem cifra. No próprio computador (testes, e http://tauri.localhost no Windows) não há o que proteger. */
export function secured(href: string): string | null { const u = new URL(href); if (u.protocol !== 'http:' || /(?:^|\.)localhost$|^127\.|^\[::1\]$/.test(u.hostname)) return null; u.protocol = 'https:'; return u.href; }
