-- Prova real feita pela própria central. detail é público e só tem resultado; private guarda o que os passos passam entre si.
CREATE TABLE homologation(run TEXT NOT NULL, step TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL, ms INTEGER NOT NULL DEFAULT 0, detail TEXT NOT NULL DEFAULT '{}', private TEXT, PRIMARY KEY(run, step)) STRICT;
