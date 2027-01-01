/**
 * Chamada REAL a cada modelo gratuito com chave, com a central inteira em volta (Worker e D1 locais): um pedido por modelo, só com frase fixa e pública.
 * As chaves ficam no proxy ou nas variáveis de ambiente. Uso: NODE_USE_ENV_PROXY=1 node benchmarks/modelos.ts [provedor]
 */
import { createHash } from 'node:crypto';
import { Nexus, empty } from '../apps/api/test/harness.ts';
import { PROVIDERS } from '../apps/api/src/registry.ts';
const list = PROVIDERS.filter((p) => p.billing === 'free' && p.secret && p.models.length && (!process.argv[2] || p.id === process.argv[2])), hosts = new Map(list.map((p) => [new URL(p.endpoint!).hostname, p])), key = (p: (typeof list)[number]): string => process.env[p.secret!] ?? 'injetada-pelo-proxy';
async function run(p: (typeof list)[number]): Promise<boolean> {
  const mail = 'dono@exemplo.com', n = await Nexus.start({ [p.secret!]: key(p), ADMIN_EMAIL: mail }); let status = 0, cost: unknown, good = true;
  n.real = (u, body) => (hosts.has(u.hostname) ? fetch(u, { method: 'POST', headers: { authorization: 'Bearer ' + key(p), 'content-type': 'application/json' }, body }).then(async (r) => { status = r.status; cost = /"cost":\s*([\d.e-]+)/.exec(await r.clone().text())?.[1]; return r; }) : undefined); n.net = (u) => (hosts.has(u.hostname) ? undefined : empty);
  try {
    const { token, account_id } = await n.device(); await n.call('PATCH', '/v1/account', { allow_training_providers: true }, { token });
    await n.sql(`UPDATE accounts SET firebase_uid='uid-dono' WHERE id='${account_id}'`); await n.sql(`INSERT INTO flags(key,value) VALUES('admin.uid.${createHash('sha256').update(mail).digest('hex').slice(0, 16)}','uid-dono')`);
    for (const m of p.models) {
      await n.sql(`INSERT OR REPLACE INTO flags(key,value) VALUES('provider.${p.id}.model','${m.id}')`); await n.sql('DELETE FROM breakers'); status = 0; cost = undefined;
      const t0 = Date.now(), a = (await n.ask(token, 'Escreve um poema de dois versos sobre o mar')).json, ok = a.kind === 'answer' && a.model === m.id && /\bmar(?:és?)?\b|onda|água|areia|azul/i.test(a.text); good &&= ok;
      console.log(`${ok ? 'CERTO ' : 'FALHOU'} ${p.id} ${m.id} | HTTP ${status || 'sem resposta'} | ${Date.now() - t0} ms | custo ${cost ?? 'não informado'} | ${String(a.text).replace(/\s+/g, ' ').slice(0, 110)}`); await n.sql("DELETE FROM turns").catch(() => {});
    }
  } finally { await n.stop(); } return good;
}
process.exitCode = (await Promise.all(list.map(run))).every(Boolean) ? 0 : 1;
