-- ELONEXT NEXUS: esquema inicial. SQLite padrão + FTS5: roda em D1, Turso/libSQL e SQLite local sem mudança.
CREATE TABLE accounts(id TEXT PRIMARY KEY, firebase_uid TEXT UNIQUE, settings TEXT NOT NULL DEFAULT '{}', rev INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL) STRICT;
CREATE TABLE devices(id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, platform TEXT NOT NULL, app_version TEXT, name TEXT, created_at INTEGER NOT NULL, last_seen_day INTEGER NOT NULL) STRICT;
CREATE INDEX devices_account ON devices(account_id);
CREATE TABLE link_codes(code_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, expires_at INTEGER NOT NULL) STRICT;
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) STRICT;

CREATE TABLE sync_items(account_id TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT, rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY(account_id, collection, id)) STRICT;
CREATE INDEX sync_rev ON sync_items(account_id, rev);

CREATE TABLE knowledge(
  id INTEGER PRIMARY KEY, hash TEXT NOT NULL UNIQUE, title TEXT NOT NULL, body TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'pt', topic TEXT NOT NULL DEFAULT 'geral',
  source TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', license TEXT NOT NULL, author TEXT, published_at TEXT,
  confidence REAL NOT NULL, status TEXT NOT NULL CHECK(status IN ('active','quarantine','rejected','archived')), reason TEXT,
  version INTEGER NOT NULL DEFAULT 1, verified_at INTEGER NOT NULL, expires_at INTEGER, created_at INTEGER NOT NULL) STRICT;
CREATE INDEX knowledge_status ON knowledge(status, id);
CREATE TABLE knowledge_history(knowledge_id INTEGER NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT, at INTEGER NOT NULL) STRICT;
CREATE INDEX history_item ON knowledge_history(knowledge_id);
CREATE VIRTUAL TABLE knowledge_fts USING fts5(title, body, content='knowledge', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER knowledge_ai AFTER INSERT ON knowledge BEGIN
  INSERT INTO knowledge_fts(rowid, title, body) VALUES (new.id, new.title, new.body);
END;
CREATE TRIGGER knowledge_ad AFTER DELETE ON knowledge BEGIN
  INSERT INTO knowledge_fts(knowledge_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
END;
CREATE TRIGGER knowledge_au AFTER UPDATE OF title, body ON knowledge BEGIN
  INSERT INTO knowledge_fts(knowledge_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
  INSERT INTO knowledge_fts(rowid, title, body) VALUES (new.id, new.title, new.body);
END;
CREATE TABLE edges(subject TEXT NOT NULL, predicate TEXT NOT NULL, object TEXT NOT NULL, knowledge_id INTEGER NOT NULL, PRIMARY KEY(subject, predicate)) STRICT;
CREATE INDEX edges_item ON edges(knowledge_id);

CREATE TABLE answers(key TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, response TEXT NOT NULL, question TEXT, hits INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL) STRICT;
CREATE TABLE answer_refs(answer_id TEXT NOT NULL, knowledge_id INTEGER NOT NULL, PRIMARY KEY(answer_id, knowledge_id)) STRICT;
CREATE INDEX refs_item ON answer_refs(knowledge_id);
CREATE TABLE feedback(answer_id TEXT NOT NULL, account_id TEXT NOT NULL, verdict TEXT NOT NULL, comment TEXT, at INTEGER NOT NULL, PRIMARY KEY(answer_id, account_id)) STRICT;
CREATE TABLE knowledge_reports(knowledge_id INTEGER NOT NULL, account_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(knowledge_id, account_id)) STRICT;

CREATE TABLE quota(bucket TEXT NOT NULL, win INTEGER NOT NULL, used INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(bucket, win)) STRICT;
CREATE INDEX quota_expiry ON quota(expires_at);
CREATE TABLE leases(key TEXT PRIMARY KEY, until INTEGER NOT NULL) STRICT;
CREATE TABLE idempotency(key TEXT PRIMARY KEY, body_hash TEXT NOT NULL, response TEXT, expires_at INTEGER NOT NULL) STRICT;
CREATE TABLE breakers(provider TEXT PRIMARY KEY, failures INTEGER NOT NULL, open_until INTEGER NOT NULL, last_error TEXT) STRICT;
CREATE TABLE flags(key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE metrics(day INTEGER NOT NULL, name TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(day, name)) STRICT;
CREATE TABLE audit(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT, detail TEXT) STRICT;
CREATE TABLE incidents(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL) STRICT;
CREATE TABLE backups(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, destination TEXT NOT NULL, items INTEGER NOT NULL, sha256 TEXT NOT NULL, ok INTEGER NOT NULL, detail TEXT) STRICT;
