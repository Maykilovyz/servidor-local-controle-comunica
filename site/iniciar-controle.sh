#!/usr/bin/env bash
# Liga tudo com um clique: servidor do site + ponte do controle USB + navegador.
# Usado pelo atalho "Roda de Palavras" da area de trabalho.
cd "$(dirname "$(readlink -f "$0")")" || exit 1

URL="http://localhost:8000"
LOG="${XDG_CACHE_HOME:-$HOME/.cache}/roda-de-palavras-servidor.log"
mkdir -p "$(dirname "$LOG")"
PID_SERVIDOR=""

abrir_site() {
  echo "Abrindo o site..."
  if command -v microsoft-edge-stable >/dev/null; then
    setsid -f microsoft-edge-stable "$URL" >/dev/null 2>&1
  elif command -v microsoft-edge >/dev/null; then
    setsid -f microsoft-edge "$URL" >/dev/null 2>&1
  else
    setsid -f xdg-open "$URL" >/dev/null 2>&1
  fi
}

encerrar() {
  if [ -n "$PID_SERVIDOR" ] && kill -0 "$PID_SERVIDOR" 2>/dev/null; then
    echo
    echo "Desligando o servidor..."
    kill "$PID_SERVIDOR" 2>/dev/null
    wait "$PID_SERVIDOR" 2>/dev/null
  fi
  exit 0
}
trap encerrar INT TERM HUP EXIT

# Servidor de outra pasta (por exemplo, a antiga) ligado na porta: desliga ele,
# para nao abrir o site velho.
for pid in $(pgrep -f "^python3 servidor_controle.py"); do
  if [ "$(readlink -f "/proc/$pid/cwd")" != "$(pwd -P)" ]; then
    echo "Desligando o servidor de outra pasta..."
    kill "$pid" 2>/dev/null
    sleep 1
  fi
done

if curl -s -o /dev/null --max-time 2 "$URL"; then
  echo "O servidor ja esta ligado."
  abrir_site
  sleep 2
  exit 0
fi

echo "Ligando o servidor..."
python3 servidor_controle.py > "$LOG" 2>&1 &
PID_SERVIDOR=$!

for _ in $(seq 1 20); do
  curl -s -o /dev/null --max-time 1 "$URL" && break
  sleep 0.5
done
if ! curl -s -o /dev/null --max-time 1 "$URL"; then
  echo "Nao consegui ligar o servidor. Veja o arquivo $LOG"
  read -r -p "Aperte Enter para fechar."
  exit 1
fi

abrir_site
echo
echo "Feche esta janela ou aperte Ctrl+C para desligar."
echo

# Mostra o estado do controle com mensagens simples.
tail -n +1 -F --pid="$PID_SERVIDOR" "$LOG" 2>/dev/null | while IFS= read -r linha; do
  case "$linha" in
    "Controle conectado"*) echo "Controle conectado." ;;
    "Placa nao encontrada"*) echo "Placa nao encontrada, confira o cabo USB." ;;
    "Controle desconectado"*) echo "Controle desconectado, confira o cabo USB." ;;
    "Nao consegui abrir"*) echo "$linha" ;;
  esac
done &
wait "$PID_SERVIDOR"
