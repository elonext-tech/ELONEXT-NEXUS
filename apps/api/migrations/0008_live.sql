-- Bloqueio de conta pelo painel. A linha do tempo de um pedido guarda só por onde ele passou e quanto demorou: nem pergunta, nem resposta, nem conta.
ALTER TABLE accounts ADD COLUMN blocked_at INTEGER;
-- seq sobe a cada mudança, então quem acompanha pede só o que veio depois. "who" é um resumo que muda todo dia.
CREATE TABLE traces(
  seq INTEGER PRIMARY KEY, id TEXT NOT NULL, at INTEGER NOT NULL, ended INTEGER, platform TEXT NOT NULL, route TEXT,
  state TEXT NOT NULL CHECK(state IN ('running','done','failed')), hops TEXT NOT NULL, who TEXT NOT NULL) STRICT;
