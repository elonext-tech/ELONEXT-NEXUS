import { expect, test } from 'vitest';
import { Nexus, SECRETS, front } from './harness.ts';
const NEW = 'https://elonext-nexus.pages.dev', OLD = 'https://nexus.test';
test('quem entrou pelo endereço antigo continua dentro pelo novo, e o contrário, com os mesmos dados', async () => {
  const n = await Nexus.start(), gate = front(n.mf); try {
    const at = async (base: string, path: string, body?: unknown, headers: Record<string, string> = {}) => { const r = await (base === NEW ? gate : n.mf).dispatchFetch(base + path, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, json: (await r.json().catch(() => null)) as any }; };
    const old = await n.device(), auth = { authorization: 'Bearer ' + old.token };
    const w = await at(NEW, '/v1/sync', { since: 0 }, auth); expect(w.status).toBe(200);
    const mine = await at(NEW, '/v1/account', undefined, auth); expect(mine.status).toBe(200); expect(mine.json.id).toBe((await at(OLD, '/v1/account', undefined, auth)).json.id);
    const fresh = await at(NEW, '/v1/devices/register', { platform: 'windows', invite: SECRETS.INVITE_CODE }); expect(fresh.status).toBe(200); expect((await at(OLD, '/v1/account', undefined, { authorization: 'Bearer ' + fresh.json.token })).status).toBe(200);
    // Página de um endereço não age no outro em nome de quem está dentro.
    for (const [base, from] of [[NEW, OLD], [OLD, NEW]] as const) expect((await at(base, '/admin/v1/login', { token: SECRETS.ADMIN_TOKEN, totp: '000000' }, { origin: from })).status).toBe(403);
  } finally { await gate.dispose(); }
});
