import { defineConfig, type Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { css } from '@nexus/design';
const tokens = (): Plugin => ({ name: 'nexus-tokens', resolveId: (id) => (id === 'virtual:tokens.css' ? '\0tokens.css' : null), load: (id) => (id === '\0tokens.css' ? css() : null) });
/** O service worker guarda só a casca do aplicativo. A versão muda quando qualquer arquivo muda. */
const worker = (): Plugin => ({ name: 'nexus-sw', generateBundle(_, bundle) {
  const files = ['/', ...Object.keys(bundle).filter((f) => /\.(?:js|css)$/.test(f) && !/admin|entrar/.test(f)).map((f) => '/' + f), '/manifest.webmanifest', '/icon-192.png', '/ghost.png'], version = createHash('sha256').update(JSON.stringify(Object.keys(bundle).sort())).digest('hex').slice(0, 12);
  this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const V='nexus-${version}',F=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||/^\\/(?:v1|admin|entrar)/.test(u.pathname))return;
if(e.request.mode==='navigate'&&u.pathname==='/')e.respondWith(fetch(e.request).catch(()=>caches.match('/')));else if(F.includes(u.pathname))e.respondWith(caches.match(u.pathname).then(r=>r||fetch(e.request)))});` }); } });
export default defineConfig({ root: import.meta.dirname, plugins: [tokens(), worker()], build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', modulePreload: { polyfill: false }, rollupOptions: { input: { index: import.meta.dirname + '/index.html', admin: import.meta.dirname + '/admin.html', entrar: import.meta.dirname + '/entrar.html' } } } });
