#!/bin/bash
# Deja el servicio de WhatsApp corriendo siempre en este Mac. Repetirlo actualiza la instalación.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="$(pwd -P)"
LABEL="com.gym.whatsapp-worker"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/gym-whatsapp.log"
fail() { echo "✖ $1" >&2; exit 1; }

[ "$(uname)" = Darwin ] || fail "Este instalador es solo para Mac."
case "$DIR" in
  "$HOME/Documents"*|"$HOME/Desktop"*|"$HOME/Downloads"*|"$HOME/Library/Mobile Documents"*)
    fail "macOS bloquea los servicios automáticos en Documentos, Escritorio, Descargas e iCloud. Mueve esta carpeta a: $HOME/gym_whatsapp" ;;
esac
command -v node >/dev/null || fail "Falta Node.js. Instala la versión LTS desde https://nodejs.org y vuelve a intentarlo."
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)' || fail "Node.js es muy antiguo ($(node -v)). Instala la versión LTS desde https://nodejs.org"
[ -f .env.local ] || fail "Falta el archivo .env.local en $DIR"
for v in DATABASE_URL APP_SECRET; do grep -qE "^$v=.+" .env.local || fail "Falta $v en .env.local"; done
chmod 600 .env.local

echo "Instalando dependencias…"
npm ci --omit=dev --no-audit --no-fund --loglevel=error

# Ruta real de Node: la de gestores como fnm o nvm puede ser temporal.
NODE="$(node -p 'require("fs").realpathSync(process.execPath)')"
mkdir -p "$(dirname "$PLIST")" "$(dirname "$LOG")"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$PLIST"
plutil -create xml1 "$PLIST"
put() { plutil -insert "$@" "$PLIST"; }
put Label -string "$LABEL"
put ProgramArguments -array
put ProgramArguments.0 -string "$NODE"
put ProgramArguments.1 -string "--env-file=.env.local"
put ProgramArguments.2 -string "worker/index.ts"
put WorkingDirectory -string "$DIR"
put EnvironmentVariables -dictionary
put EnvironmentVariables.KEEP_AWAKE -string 1
put RunAtLoad -bool true
put KeepAlive -bool true
put ThrottleInterval -integer 30
put StandardOutPath -string "$LOG"
put StandardErrorPath -string "$LOG"

: > "$LOG"; chmod 600 "$LOG"
# Tras un bootout, launchd puede tardar un momento en aceptar de nuevo el servicio.
for i in 1 2 3 4 5 6 7 8 9 10; do
  launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null && break
  [ "$i" = 10 ] && fail "macOS no pudo cargar el servicio."
  sleep 1
done

for i in $(seq 1 20); do
  if grep -q "Servicio iniciado" "$LOG"; then
    echo "✔ Listo. El servicio está activo y arrancará solo al iniciar sesión en este Mac."
    echo "  Ahora entra al panel web > Conexiones y enlaza WhatsApp."
    exit 0
  fi
  sleep 1
done
echo "El servicio quedó instalado, pero todavía no confirma el arranque. Últimos mensajes:"
tail -5 "$LOG"
exit 1
