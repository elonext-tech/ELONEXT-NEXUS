# Recuperação

A fonte da verdade é o D1. O que existe para recuperar:

| Cópia | Contém | Onde |
|---|---|---|
| Time Travel do D1 | Tudo, inclusive dado pessoal. A janela depende do plano; confira no painel | Cloudflare |
| Cópia diária | Conhecimento coletivo, 200 itens por dia, com soma de verificação | Supabase |
| Exportação manual | Conhecimento coletivo em NDJSON | Onde você guardar |

O dado pessoal não vai para a cópia externa, de propósito. Cada pessoa pode baixar o seu em Ajustes, e cada aparelho guarda a própria memória.

Os comandos leem `NEXUS_URL`, `ADMIN_TOKEN` e `ADMIN_TOTP_SECRET` do ambiente.

- **Exportar**: painel, Conhecimento, Exportar. Ou `node scripts/nexus.ts export <arquivo>`.
- **Restaurar um arquivo**: painel, Conhecimento, Restaurar. Itens rejeitados continuam rejeitados.
- **Central vazia**: publique de novo e use `from-supabase <arquivo>` e depois `restore <arquivo>`. Uma página alterada é recusada.
- **Banco apagado ou alterado por engano**: `npx wrangler d1 time-travel restore elonext-nexus --timestamp=<data>`.
- **Publicação com defeito**: `npx wrangler rollback`, ou publique o commit anterior.
- **Cloudflare D1 fora do ar**: a variável `DATABASE=turso` muda para o banco reserva. É uma decisão manual, porque trocar sozinho dividiria os dados em dois lugares. A reserva começa sem dado pessoal.
- **Chave vazada**: revogue no painel do provedor, crie outra, troque no GitHub e publique. `INVITE_CODE` e `ADMIN_TOKEN` trocam do mesmo jeito.

Ensaiado: 450 itens reconstruídos da cópia externa numa central vazia, e uma cópia adulterada recusada (`apps/api/test/recovery.test.ts`, com serviços simulados). Falta ensaiar com as contas reais.
