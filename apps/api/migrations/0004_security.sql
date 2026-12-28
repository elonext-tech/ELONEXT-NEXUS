-- Até quando a sessão do painel pode executar ação sensível sem repetir o código de 6 dígitos.
ALTER TABLE admin_sessions ADD COLUMN confirmed_until INTEGER NOT NULL DEFAULT 0;
-- O registro de alterações só cresce: nem um erro da própria central consegue reescrever ou apagar.
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN
  SELECT RAISE(ABORT, 'registro protegido');
END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN
  SELECT RAISE(ABORT, 'registro protegido');
END;
