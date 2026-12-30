-- Em quantos itens cada palavra aparece: a busca começa pelas raras e não percorre o acervo inteiro por causa de uma palavra comum.
CREATE VIRTUAL TABLE knowledge_vocab USING fts5vocab(knowledge_fts, row);
-- Pacotes opcionais do aplicativo (vozes). Só dados. O arquivo fica em pedaços no KV, no mesmo lugar das versões; aqui só o que o identifica.
CREATE TABLE packs(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('stable','beta')), size INTEGER NOT NULL, sha256 TEXT NOT NULL, license TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  parts TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('uploading','published','withdrawn')), downloads INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, published_at INTEGER) STRICT;
CREATE INDEX packs_name ON packs(name, status, version);
