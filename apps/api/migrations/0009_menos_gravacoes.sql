-- Menos linhas gravadas por pedido. Só acrescenta: as tabelas antigas ficam como estão, para o código anterior continuar funcionando se for preciso voltar.
-- WITHOUT ROWID grava uma linha onde a tabela comum gravava duas (a linha e o índice da chave).
CREATE TABLE replays(key TEXT PRIMARY KEY, body_hash TEXT NOT NULL, response TEXT, expires_at INTEGER NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO replays(key,body_hash,response,expires_at) SELECT key,body_hash,response,expires_at FROM idempotency WHERE expires_at>unixepoch();
CREATE TABLE turns(key TEXT PRIMARY KEY, until INTEGER NOT NULL) STRICT, WITHOUT ROWID;
-- Todos os contadores de um dia numa linha só, em JSON: gravar dez contadores custa uma linha, não dez.
CREATE TABLE measures(day INTEGER PRIMARY KEY, body TEXT NOT NULL) STRICT;
-- Os dias antigos continuam na tabela de antes; esta visão junta os dois.
CREATE VIEW metric_days AS SELECT day,name,value FROM metrics UNION ALL SELECT m.day,j.key,j.value FROM measures m,json_each(m.body) j;
