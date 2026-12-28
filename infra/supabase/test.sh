#!/usr/bin/env bash
# Aplica o esquema duas vezes num PostgreSQL temporário e confere quem consegue ler. Uso: test.sh (PostgreSQL 16 instalado)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); bin=$(ls -d /usr/lib/postgresql/*/bin | tail -1); d=$(mktemp -d); chmod 755 "$d"
as() { if [ "$(id -u)" = 0 ]; then chown -R postgres "$d"; runuser -u postgres -- "$@"; else "$@"; fi; }
trap 'as "$bin/pg_ctl" -D "$d/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$d"' EXIT
as "$bin/initdb" -D "$d/db" -A trust -U postgres >/dev/null; as "$bin/pg_ctl" -w -D "$d/db" -o "-k $d -c listen_addresses=''" -l "$d/log" start >/dev/null
q() { psql -h "$d" -U postgres -v ON_ERROR_STOP=1 -qtA "$@"; }
q -c 'create role anon; create role authenticated; create role service_role bypassrls;'
cp "$here/schema.sql" "$d/schema.sql"; q -f "$d/schema.sql"; q -f "$d/schema.sql" 2>/dev/null
q -c "set role service_role; insert into nexus_backup values (0, now(), 1, repeat('a',64), '{}') on conflict (first_after) do update set items = 2;"
[ "$(q -c 'set role service_role; select count(*) from nexus_backup')" = 1 ] && echo "ok  a chave de serviço grava e lê"
for r in anon authenticated; do if q -c "set role $r; select * from nexus_backup" >/dev/null 2>&1; then echo "FALHA: $r leu a cópia"; exit 1; else echo "ok  $r não lê"; fi; done
