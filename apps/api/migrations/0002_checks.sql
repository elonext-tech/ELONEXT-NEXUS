-- Último resultado de cada verificação de integração. simulated=1 nunca é mostrado como teste real.
CREATE TABLE checks(service TEXT PRIMARY KEY, at INTEGER NOT NULL, simulated INTEGER NOT NULL, connected INTEGER NOT NULL, tested INTEGER NOT NULL, ms INTEGER NOT NULL, quota TEXT, error TEXT) STRICT;
