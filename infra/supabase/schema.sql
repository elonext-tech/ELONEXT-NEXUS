-- Cópia externa do conhecimento coletivo. Cole no SQL Editor do Supabase e toque em Run. Repetir não estraga nada.
-- Aqui não entra dado pessoal: só o que GET /admin/v1/export devolve.
create table if not exists public.nexus_backup (
  first_after bigint primary key check (first_after >= 0),
  saved_at timestamptz not null,
  items integer not null check (items >= 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  ndjson text not null
);
-- Sem política nenhuma, a RLS nega tudo a quem usa a chave pública. Só a chave de serviço, guardada na central, entra.
alter table public.nexus_backup enable row level security;
alter table public.nexus_backup force row level security;
revoke all on public.nexus_backup from anon, authenticated;
grant select, insert, update on public.nexus_backup to service_role;
