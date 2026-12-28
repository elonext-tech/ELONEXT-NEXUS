import { afterAll, beforeAll, expect, test } from 'vitest';
import { Admin, fromSupabase, verify } from '../../../scripts/nexus.ts';
import { Nexus, SECRETS, empty } from './harness.ts';
let a: Nexus, b: Nexus; const stored = new Map<number, any>(); beforeAll(async () => { a = await Nexus.start({ SUPABASE_URL: 'https://projetoteste1.supabase.co', SUPABASE_SERVICE_KEY: 'chave' }); b = await Nexus.start(); a.net = (u, body) => { if (u.hostname.endsWith('supabase.co')) stored.set(body.first_after, body); return empty; }; }); afterAll(() => Promise.all([a.stop(), b.stop()]));
const open = async (n: Nexus) => new Admin(String(await n.mf.ready)).login(SECRETS.ADMIN_TOKEN, SECRETS.ADMIN_TOTP_SECRET);
test('perda total: a cópia externa refaz o conhecimento numa central vazia, pela rede e com o programa real', async () => {
  await a.sql(`WITH RECURSIVE i(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM i WHERE x<450) INSERT INTO knowledge(hash,title,body,source,license,confidence,status,verified_at,created_at) SELECT printf('%064x',x),'Item '||x,'Corpo com acentuação número '||x||char(10)||'segunda linha','teste','CC0',0.9,'active',1,1 FROM i`);
  const admin = await open(a); for (let i = 0; i < 3; i++) expect((await (await admin.call('POST', '/admin/v1/maintenance')).json() as any).copia).toBe('feita');
  expect([...stored.keys()]).toEqual([0, 200, 400]);
  const copy = await fromSupabase('https://x', 'k', (async () => new Response(JSON.stringify([...stored.values()]))) as unknown as typeof fetch); expect(verify(copy)).toBe(450);
  const other = await open(b); expect(await other.restore(copy)).toEqual({ restored: 450, skipped: 0 }); expect(await other.restore(copy)).toEqual({ restored: 0, skipped: 450 });
  expect(await b.sql('SELECT hash,title,body FROM knowledge ORDER BY hash')).toEqual(await a.sql('SELECT hash,title,body FROM knowledge ORDER BY hash')); expect(await other.export()).toBe(await admin.export());
  expect((await b.sql("SELECT COUNT(*) n FROM knowledge_fts WHERE knowledge_fts MATCH 'acentuacao'"))[0].n).toBe(450);
});
test('cópia adulterada é recusada', async () => { await expect(fromSupabase('https://x', 'k', (async () => new Response(JSON.stringify([{ first_after: 0, ndjson: 'x', sha256: 'errado' }]))) as unknown as typeof fetch)).rejects.toThrow(/corrompida/); });
test('exportação e restauração longas renovam a confirmação sozinhas', async () => {
  const n = await Nexus.start(); try { await n.sql("INSERT INTO knowledge(hash,title,body,source,license,confidence,status,verified_at,created_at) VALUES(printf('%064x',1),'Item','Corpo','teste','CC0',0.9,'active',1,1)");
    const admin = await open(n), expire = () => n.sql('UPDATE admin_sessions SET confirmed_until=0'); await expire(); const copy = await admin.export(); expect(verify(copy)).toBe(1);
    await expire(); await n.sql("DELETE FROM quota WHERE bucket LIKE 'totp%'"); expect(await admin.restore(copy)).toEqual({ restored: 0, skipped: 1 }); } finally { await n.stop(); }
});
