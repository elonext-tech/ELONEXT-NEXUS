-- Resposta do teste de cada provedor: conectar e acertar são coisas diferentes.
ALTER TABLE checks ADD COLUMN answer TEXT;
-- O último teste do OpenRouter falhou: ele fica parado até um teste novo passar no painel. Os ajustes do proprietário não mudam.
INSERT OR REPLACE INTO breakers(provider,failures,open_until,last_error) SELECT service,2,at+2592000,error FROM checks WHERE service='openrouter' AND error IS NOT NULL;
