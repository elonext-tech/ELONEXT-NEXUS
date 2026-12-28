-- Respostas contestadas aguardam uma pessoa. Só acrescenta: nada do que existe muda. Não guarda quem contestou.
-- excluded e fixed são decisões de uma pessoa e continuam valendo se a mesma pergunta for contestada de novo.
CREATE TABLE reviews(key TEXT PRIMARY KEY, answer_id TEXT NOT NULL, question TEXT, answer TEXT, sources TEXT NOT NULL DEFAULT '[]', verdict TEXT NOT NULL, comment TEXT, reports INTEGER NOT NULL DEFAULT 1, excluded TEXT NOT NULL DEFAULT '[]', fixed TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','right','wrong','fixed')), created_at INTEGER NOT NULL, closed_at INTEGER) STRICT;
CREATE INDEX reviews_status ON reviews(status, created_at);
-- Ensaio de recuperação: mesmo formato do conhecimento, sem busca nem ligação com ele. Fica vazia fora do ensaio.
CREATE TABLE restore_drill(
  id INTEGER PRIMARY KEY, hash TEXT NOT NULL UNIQUE, title TEXT NOT NULL, body TEXT NOT NULL, lang TEXT NOT NULL, topic TEXT NOT NULL, source TEXT NOT NULL, url TEXT NOT NULL, license TEXT NOT NULL, author TEXT, published_at TEXT,
  confidence REAL NOT NULL, status TEXT NOT NULL, reason TEXT, version INTEGER NOT NULL, verified_at INTEGER NOT NULL, expires_at INTEGER, created_at INTEGER NOT NULL) STRICT;
