/**
 * Prova no emulador oficial que as regras negam tudo, a anônimo, a quem entrou e a quem diz ser administrador. Não toca em projeto real.
 * Uso, numa pasta fora do repositório: npm i firebase-tools @firebase/rules-unit-testing firebase
 * NODE_PATH=<pasta>/node_modules <pasta>/node_modules/.bin/firebase emulators:exec --project demo-nexus "node rules.test.mjs"  (precisa de Java 21)
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const need = createRequire((process.env.NODE_PATH ?? '.') + '/x.js'), { initializeTestEnvironment, assertFails } = need('@firebase/rules-unit-testing');
const text = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId: 'demo-nexus', firestore: { rules: text('firestore.rules') }, database: { rules: text('database.rules.json') }, storage: { rules: text('storage.rules') } });
const who = { anônimo: env.unauthenticatedContext(), 'quem entrou': env.authenticatedContext('ana'), 'quem diz ser administrador': env.authenticatedContext('bia', { admin: true, role: 'admin' }) };
let n = 0; const deny = async (name, p) => { await assertFails(p); n++; console.log('ok  negado: ' + name); };
for (const [w, c] of Object.entries(who)) {
  const fs = c.firestore(), db = c.database(), st = c.storage();
  await deny(`${w} lê o Firestore`, fs.doc('users/ana').get()); await deny(`${w} lista o Firestore`, fs.collection('users').get()); await deny(`${w} grava no Firestore`, fs.doc('users/ana').set({ a: 1 }));
  await deny(`${w} lê o Realtime Database`, db.ref('users/ana').get()); await deny(`${w} grava no Realtime Database`, db.ref('users/ana').set(1));
  await deny(`${w} lê o Storage`, st.ref('a.txt').getMetadata()); await deny(`${w} envia ao Storage`, st.ref('a.txt').putString('x').then());
}
await env.cleanup(); console.log(`${n} acessos negados`); process.exit(n === 21 ? 0 : 1);
