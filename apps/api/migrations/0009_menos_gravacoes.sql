-- Menos linhas gravadas por pedido. Só acrescenta: as tabelas antigas ficam como estão, para o código anterior continuar funcionando se for preciso voltar.
-- WITHOUT ROWID grava uma linha onde a tabela comum gravava duas (a linha e o índice da chave).
-- Uma linha por conta no lugar de uma por minuto e outra por dia.
CREATE TABLE asks(account_id TEXT PRIMARY KEY, minute INTEGER NOT NULL, minute_used INTEGER NOT NULL, day INTEGER NOT NULL, day_used INTEGER NOT NULL) STRICT, WITHOUT ROWID;
-- O limite do dia da publicação continua valendo depois dela.
INSERT INTO asks(account_id,minute,minute_used,day,day_used) SELECT substr(bucket,9),0,0,win,used FROM quota WHERE bucket LIKE 'ask-day:%' AND win=unixepoch()/86400;
CREATE TABLE replays(key TEXT PRIMARY KEY, body_hash TEXT NOT NULL, response TEXT, expires_at INTEGER NOT NULL) STRICT, WITHOUT ROWID;
INSERT INTO replays(key,body_hash,response,expires_at) SELECT key,body_hash,response,expires_at FROM idempotency WHERE expires_at>unixepoch();
CREATE TABLE turns(key TEXT PRIMARY KEY, until INTEGER NOT NULL) STRICT, WITHOUT ROWID;
-- Todos os contadores de um dia numa linha só, em JSON: gravar dez contadores custa uma linha, não dez.
CREATE TABLE measures(day INTEGER PRIMARY KEY, body TEXT NOT NULL) STRICT;
-- Os dias antigos continuam na tabela de antes; esta visão junta os dois.
CREATE VIEW metric_days AS SELECT day,name,value FROM metrics UNION ALL SELECT m.day,j.key,j.value FROM measures m,json_each(m.body) j;
