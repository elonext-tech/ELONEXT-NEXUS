-- Versões oficiais do aplicativo. O arquivo fica em pedaços no KV; aqui só o que o identifica.
CREATE TABLE releases(
  id TEXT PRIMARY KEY, platform TEXT NOT NULL CHECK(platform IN ('android','windows','linux','macos')), package TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('stable','beta')),
  version_code INTEGER NOT NULL DEFAULT 0, version_name TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL, sha256 TEXT NOT NULL, cert_sha256 TEXT NOT NULL DEFAULT '', min_sdk INTEGER NOT NULL DEFAULT 0, abis TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '', parts TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL CHECK(status IN ('uploading','published','withdrawn')), downloads INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, published_at INTEGER) STRICT;
CREATE INDEX releases_latest ON releases(platform, package, channel, status, version_code);
-- Operação que um aparelho pede e outro da mesma conta executa ou acompanha. Um executor por vez, dono de uma credencial de curta duração.
CREATE TABLE operations(
  account_id TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, command TEXT NOT NULL, origin TEXT NOT NULL, target TEXT,
  state TEXT NOT NULL CHECK(state IN ('queued','running','waiting','paused','done','failed','canceled','expired')), code TEXT, progress INTEGER, result TEXT,
  executor TEXT, lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(account_id, id)) STRICT;
CREATE INDEX operations_rev ON operations(account_id, rev);
-- Relatório técnico enviado por decisão da pessoa: códigos e números, sem texto livre.
CREATE TABLE client_reports(id TEXT PRIMARY KEY, account_id TEXT NOT NULL, platform TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
CREATE INDEX client_reports_at ON client_reports(at);
