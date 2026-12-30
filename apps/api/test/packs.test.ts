import { afterEach, describe, expect, test } from 'vitest';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { execFile } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { Nexus, ORIGIN, empty } from './harness.ts';
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex'), PART = 2 << 20, MAIN = 'refs/heads/main', WORK = 'refs/heads/claude/intelligent-wright-0x9t47', FLOW = 'elonext-tech/ELONEXT-NEXUS/.github/workflows/versao-android.yml@';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
let n: Nexus; afterEach(() => n?.stop());
const start = async () => { n = await Nexus.start(); n.net = (u) => (u.hostname === 'token.actions.githubusercontent.com' ? { json: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'g1' }] } } : empty); };
const oidc = (ref = MAIN, o: object = {}) => { const t = Math.floor(Date.now() / 1000), b = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url'), m = `${b({ alg: 'RS256', kid: 'g1' })}.${b({ iss: 'https://token.actions.githubusercontent.com', aud: ORIGIN, exp: t + 300, nbf: t - 5, repository_id: '1515089211', ref, event_name: 'push', runner_environment: 'github-hosted', job_workflow_ref: FLOW + ref, sha: 'c'.repeat(40), ...o })}`; return `${m}.${sign('RSA-SHA256', Buffer.from(m), privateKey).toString('base64url')}`; };
const raw = async (method: string, path: string, token: string, headers: Record<string, string> = {}, body?: Buffer) => { const r = await n.mf.dispatchFetch(ORIGIN + path, { method, body, headers: { authorization: 'Bearer ' + token, ...headers } } as any); return { status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) }; };
const file = (size: number, seed = 1): Buffer => { const b = Buffer.alloc(size); for (let i = 0; i < size; i += 64) b.writeUInt32LE((i * 2654435761 + seed) >>> 0, Math.min(i, size - 4)); return b; };
const cut = (f: Buffer) => Array.from({ length: Math.ceil(f.length / PART) }, (_, i) => f.subarray(i * PART, (i + 1) * PART));
const about = (f: Buffer, o: object = {}) => ({ name: 'voz-pt', version: 1, channel: 'stable', size: f.length, sha256: sha(f), license: 'CC-BY-4.0', notes: 'Voz em português.', hashes: cut(f).map(sha), ...o });
async function publish(token: string, f: Buffer, o: object = {}) {
  const r = await n.call('POST', '/v1/publisher/packs', about(f, o), { token }); if (r.status !== 200) return r;
  for (const [i, p] of cut(f).entries()) if (!r.json.have.includes(i)) expect((await raw('PUT', `/v1/publisher/packs/${r.json.id}?part=${i}`, token, { 'x-sha256': sha(p) }, p)).status).toBe(200);
  const v = await verify(token, r.json.id); if (v.status !== 200) return v; return n.call('POST', '/v1/publisher/packs/' + r.json.id, { action: 'publish' }, { token });
}
const verify = async (token: string, id: string) => { for (;;) { const v = await n.call('POST', '/v1/publisher/packs/' + id, { action: 'verify' }, { token }); if (v.status !== 200 || v.json.done) return v; } };
const used = async (b: string) => (await n.sql('SELECT used FROM quota WHERE bucket=?', b))[0]?.used ?? 0;

describe('pacotes', () => {
  test('o roteiro do Actions publica de verdade, e a segunda vez não envia nada', async () => {
    await start(); const f = file(PART + 99), dir = mkdtempSync(tmpdir() + '/pacotes-'), puts: string[] = [];
    const web = createServer(async (q, a) => {
      const parts: Buffer[] = []; for await (const c of q) parts.push(c as Buffer); if (q.url!.startsWith('/token')) return a.end(JSON.stringify({ value: oidc(MAIN, { repository_id: '1515089211', job_workflow_ref: 'elonext-tech/ELONEXT-NEXUS/.github/workflows/pacotes-de-voz.yml@' + MAIN }) }));
      if (q.method === 'PUT') puts.push(q.url!); const { host: _, connection: __, ...headers } = q.headers as Record<string, string>, r = await n.mf.dispatchFetch(ORIGIN + q.url, { method: q.method, headers, ...(parts.length ? { body: Buffer.concat(parts) } : {}) } as any); a.writeHead(r.status); a.end(Buffer.from(await r.arrayBuffer()));
    });
    try {
      await new Promise<void>((ok) => web.listen(0, '127.0.0.1', ok)); const at = `http://127.0.0.1:${(web.address() as { port: number }).port}`;
      for (const x of ['pacotes-de-voz.py', 'entregar.py']) copyFileSync(new URL('../../../scripts/' + x, import.meta.url), dir + '/' + x);
      writeFileSync(dir + '/pacotes-de-voz.json', JSON.stringify([{ name: 'voz-pt', version: 1, size: f.length, sha256: sha(f), license: 'MIT' }])); writeFileSync(dir + '/voz-pt.zip', f);
      const go = () => new Promise<string>((ok, no) => execFile('python3', [dir + '/pacotes-de-voz.py', at, dir], { env: { PATH: process.env.PATH, no_proxy: '*', ACTIONS_ID_TOKEN_REQUEST_URL: at + '/token?a=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'x' }, timeout: 25_000 }, (e, out, err) => (e ? no(new Error(err)) : ok(out))));
      expect(await go()).toContain('publicado no canal stable, 2 de 2'); expect(puts).toHaveLength(2); const { token } = await n.device(); expect(sha((await raw('GET', '/v1/packs/voz-pt', token)).body)).toBe(sha(f)); expect(await go()).toContain('a versão já está lá'); expect(puts).toHaveLength(2);
    } finally { web.close(); rmSync(dir, { recursive: true, force: true }); }
  }, 60_000);
  test('publicado pelo Actions, aparece com o tamanho e baixa inteiro, em partes e sem repetir', async () => {
    await start(); const f = file(PART * 2 + 777), p = await publish(oidc(), f); expect(p.status, p.text).toBe(200); const { token } = await n.device();
    const list = (await n.call('GET', '/v1/packs', undefined, { token })).json; expect(list.items).toHaveLength(1); expect(list.items[0]).toMatchObject({ name: 'voz-pt', version: 1, size: f.length, sha256: sha(f), license: 'CC-BY-4.0', path: '/v1/packs/voz-pt' });
    const all = await raw('GET', '/v1/packs/voz-pt', token); expect(all.status).toBe(200); expect(sha(all.body)).toBe(sha(f)); expect(all.headers.get('etag')).toBe(`"${sha(f)}"`); expect(await used('packs')).toBe(3);
    const at = PART - 5, tail = await raw('GET', '/v1/packs/voz-pt', token, { range: `bytes=${at}-`, 'if-range': `"${sha(f)}"` }); expect(tail.status).toBe(206); expect(tail.headers.get('content-range')).toBe(`bytes ${at}-${f.length - 1}/${f.length}`); expect(tail.body.equals(f.subarray(at))).toBe(true);
    expect((await raw('GET', '/v1/packs/voz-pt', token, { range: 'bytes=10-19', 'if-range': '"outra"' })).status).toBe(200); expect((await raw('GET', '/v1/packs/voz-pt', token, { range: `bytes=${f.length}-` })).status).toBe(416);
    const before = await used('packs'), same = await raw('GET', '/v1/packs/voz-pt', token, { 'if-none-match': `"${sha(f)}"` }); expect(same.status).toBe(304); expect(same.body.length).toBe(0); expect(await used('packs')).toBe(before);
    expect((await n.call('GET', '/v1/packs/voz-pt/pieces', undefined, { token })).json).toMatchObject({ part_size: PART, hashes: cut(f).map(sha) });
  });
  test('sem conta ninguém lista nem baixa; aparelho e painel não publicam', async () => {
    await start(); const f = file(100); expect((await publish(oidc(), f)).status).toBe(200); for (const p of ['/v1/packs', '/v1/packs/voz-pt', '/v1/packs/voz-pt/pieces']) expect((await n.call('GET', p)).status).toBe(401);
    const { token } = await n.device(), h = await n.admin(); expect((await n.call('POST', '/v1/publisher/packs', about(f), { token })).status).toBe(401); expect((await n.call('POST', '/v1/publisher/packs', about(f), { headers: h })).status).toBe(401);
    for (const o of [{ repository_id: '1' }, { event_name: 'pull_request' }, { runner_environment: 'self-hosted' }, { job_workflow_ref: 'outro/ELONEXT-NEXUS/.github/workflows/versao-android.yml@' + MAIN }, { aud: 'https://outro.test' }]) expect((await n.call('POST', '/v1/publisher/packs', about(f, { version: 2 }), { token: oidc(MAIN, o) })).status).toBe(401);
    expect((await n.call('POST', '/v1/publisher/packs', about(f, { version: 2 }), { token: oidc(MAIN, { repository_id: '1515089211', job_workflow_ref: 'elonext-tech/ELONEXT-NEXUS/.github/workflows/versao-computador.yml@' + MAIN }) })).status).toBe(403);
    // O fluxo de pacotes da central publica pacote e nada mais.
    const only = oidc(MAIN, { repository_id: '1515089211', job_workflow_ref: 'elonext-tech/ELONEXT-NEXUS/.github/workflows/pacotes-de-voz.yml@' + MAIN }); expect((await publish(only, f, { version: 2 })).status).toBe(200);
    expect((await raw('PUT', '/v1/builds/' + sha(f), only, {}, f)).status).toBe(403); expect((await n.call('POST', '/v1/builds', { platform: 'windows', version_code: 1, version_name: '0.0.1', size: f.length, sha256: sha(f), hashes: [sha(f)], notes: '', proof: only }, { token: only })).status).toBe(403);
  });
  test('o ramo de trabalho só alcança o canal de teste', async () => {
    await start(); const f = file(200), t = oidc(WORK); expect((await publish(t, f)).status).toBe(403); expect((await publish(t, f, { channel: 'beta' })).status).toBe(200); const { token } = await n.device();
    expect((await n.call('GET', '/v1/packs/voz-pt', undefined, { token })).status).toBe(404); expect((await raw('GET', '/v1/packs/voz-pt?channel=beta', token)).status).toBe(200);
    const s = await n.call('POST', '/v1/publisher/packs', about(file(9), { version: 5 }), { token: oidc() }); expect((await n.call('POST', '/v1/publisher/packs/' + s.json.id, { action: 'discard' }, { token: t })).status).toBe(403);
  });
  test('pedaço trocado é recusado, envio incompleto não publica e versão não volta', async () => {
    await start(); const f = file(PART + 10), t = oidc(), r = await n.call('POST', '/v1/publisher/packs', about(f), { token: t }), other = file(PART, 9);
    expect((await raw('PUT', `/v1/publisher/packs/${r.json.id}?part=0`, t, { 'x-sha256': sha(other) }, other)).status).toBe(400); expect((await n.call('POST', '/v1/publisher/packs/' + r.json.id, { action: 'publish' }, { token: t })).status).toBe(409);
    expect((await publish(t, f, { version: 3 })).status).toBe(200); expect((await publish(t, file(50), { version: 3 })).status).toBe(409); expect((await publish(t, file(50), { version: 2 })).status).toBe(409);
  });
  test('a soma do arquivo inteiro é conferida antes de publicar; a errada some e a mesma versão pode ser enviada de novo', async () => {
    await start(); const f = file(PART + 700_001), t = oidc(), wrong = await publish(t, f, { sha256: 'a'.repeat(64) }); expect(wrong.status).toBe(400); expect(wrong.json.detail).toContain('arquivo inteiro'); expect((await n.sql('SELECT COUNT(*) n FROM packs'))[0].n).toBe(0); expect((await publish(t, f)).status).toBe(200);
  });
  test('sem terminar a conferência não publica, e a conferência anda em etapas pequenas', async () => {
    await start(); const f = file(PART + 10), t = oidc(), r = await n.call('POST', '/v1/publisher/packs', about(f), { token: t }), go = (action: string) => n.call('POST', '/v1/publisher/packs/' + r.json.id, { action }, { token: t }); expect((await go('verify')).status).toBe(409);
    for (const [i, p] of cut(f).entries()) await raw('PUT', `/v1/publisher/packs/${r.json.id}?part=${i}`, t, { 'x-sha256': sha(p) }, p); const v = await go('verify'); expect(v.json).toMatchObject({ done: false, size: f.length }); expect(v.json.checked).toBeLessThan(PART); expect((await go('publish')).json.detail).toContain('conferência');
    expect((await verify(t, r.json.id)).json).toMatchObject({ done: true, checked: f.length }); expect((await go('publish')).status).toBe(200); expect((await go('publish')).status).toBe(200);   // repetir não é erro
  });
  test('o aparelho pede pela soma que já conhece, mesmo com um pacote mais novo no ar', async () => {
    await start(); const a = file(300, 1), b = file(300, 2), t = oidc(); await publish(t, a); await publish(t, b, { version: 2 }); const { token } = await n.device();
    expect(sha((await raw('GET', '/v1/packs/voz-pt', token)).body)).toBe(sha(b)); expect(sha((await raw('GET', '/v1/packs/voz-pt?sha256=' + sha(a), token)).body)).toBe(sha(a)); expect((await raw('GET', '/v1/packs/voz-pt?sha256=' + 'a'.repeat(64), token)).status).toBe(404);
  });
  test('o teto do dia responde com frase clara, e o de uma conta não atinge a outra', async () => {
    await start(); const f = file(300); await publish(oidc(), f); const a = await n.device(), b = await n.device(), day = Math.floor(Date.now() / 86_400_000);
    await n.sql('INSERT INTO quota(bucket,win,used,expires_at) VALUES(?,?,500,9999999999)', 'pack:' + a.account_id, day); const r = await n.call('GET', '/v1/packs/voz-pt', undefined, { token: a.token }); expect(r.status).toBe(429); expect(r.json.detail).toContain('demais'); expect((await raw('GET', '/v1/packs/voz-pt', b.token)).status).toBe(200);
    await n.sql("UPDATE quota SET used=40000 WHERE bucket='packs'"); expect((await n.call('GET', '/v1/packs/voz-pt', undefined, { token: b.token })).json.code).toBe('quota_exhausted');
  });
  test('retirado pelo painel some; apagar leva os pedaços que ninguém mais usa', async () => {
    await start(); const f = file(PART + 5), same = Buffer.concat([f.subarray(0, PART), Buffer.from('fim!')]), t = oidc(), h = await n.admin(); await publish(t, f); const p2 = await publish(t, same, { name: 'voz-extra' }); expect(p2.status).toBe(200);
    const keys = async () => (await (await n.mf.getKVNamespace('HOT')).list({ prefix: 'chunk:' })).keys.length, id = (await n.call('GET', '/admin/v1/packs', undefined, { headers: h })).json.items.find((x: any) => x.name === 'voz-pt').id; expect(await keys()).toBe(3);
    expect((await n.call('POST', '/admin/v1/packs/' + id, { action: 'discard' }, { headers: h })).status).toBe(409); for (const action of ['withdraw', 'discard']) expect((await n.call('POST', '/admin/v1/packs/' + id, { action }, { headers: h })).status).toBe(200);
    expect(await keys()).toBe(2); const { token } = await n.device(); expect((await raw('GET', '/v1/packs/voz-pt', token)).status).toBe(404); expect(sha((await raw('GET', '/v1/packs/voz-extra', token)).body)).toBe(sha(same));
  });
  test('versões e pacotes dividem o espaço: o que não cabe é recusado sem apagar o que está no ar', async () => {
    await start(); const t = oidc(); await publish(t, file(300)); await n.sql("INSERT INTO releases(id,platform,package,channel,version_code,version_name,size,sha256,notes,parts,status,created_at,published_at) VALUES('rl_grande','android','tech.elonext.ai','stable',1,'0.1.0',800000000,?,'','[]','published',1,1)", 'a'.repeat(64));
    const big = 100 * 1024 * 1024, r = await n.call('POST', '/v1/publisher/packs', { ...about(file(10)), name: 'voz-grande', size: big, hashes: Array.from({ length: 50 }, (_, i) => sha(Buffer.from('p' + i))) }, { token: t }); expect(r.status).toBe(409); expect(r.json.detail).toContain('espaço gratuito');
    expect(await n.sql('SELECT (SELECT COUNT(*) FROM packs) p,(SELECT COUNT(*) FROM releases) r')).toEqual([{ p: 1, r: 1 }]);
  });
});
