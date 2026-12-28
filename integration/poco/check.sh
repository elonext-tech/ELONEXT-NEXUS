#!/usr/bin/env bash
# Compila e roda o adaptador contra as fontes do POCO, só leitura. Uso: check.sh <clone do POCO> [revisão]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); root=$here/../..; poco=$1; rev=${2:-HEAD}; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
base=assistant/intelligence-core/src/main/java/tech/elonext/ai/knowledge
mkdir -p "$out/poco" "$out/classes"
for f in CentralSource OnlineSource; do git -C "$poco" show "$rev:$base/$f.java" > "$out/poco/$f.java"; done
unset JAVA_TOOL_OPTIONS
javac --release 8 -Xlint:all,-options -Werror -d "$out/classes" "$out"/poco/*.java "$root"/sdk/java/src/main/java/tech/elonext/nexus/*.java "$here"/src/tech/elonext/ai/nexus/*.java
javac --release 11 -cp "$out/classes" -d "$out/classes" "$here/test/NexusCentralCheck.java"
java -cp "$out/classes" NexusCentralCheck "$root/packages/contracts/fixtures"
echo "adaptador compatível com $(git -C "$poco" rev-parse "$rev")"
