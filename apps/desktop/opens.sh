#!/bin/bash
# Abre o programa instalado e espera a janela aparecer. Uso: xvfb-run -a bash apps/desktop/opens.sh elonext-desktop
"$1" & p=$!; trap 'kill $p 2>/dev/null' EXIT
for i in $(seq 40); do
  kill -0 $p 2>/dev/null || { wait $p; echo "Fechou sozinho, código $?"; exit 1; }
  if xwininfo -root -tree | grep -q '"ELONEXT"'; then sleep 5; kill -0 $p 2>/dev/null && { echo "Instalado e aberto em ${i}s"; exit 0; }; fi
  sleep 1
done
echo "Sem janela em 40s"; xwininfo -root -tree; exit 1
