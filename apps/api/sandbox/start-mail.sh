#!/usr/bin/env bash
# Starts the sandbox's two mail servers on this machine (docs/sandbox.md): Mailpit catches everything Leadoko sends
# (SMTP localhost:2525, web page http://localhost:18025) and Dovecot holds the fake inboxes (IMAP localhost:1143).
# Both use STARTTLS with a self-made certificate, made once in .sandbox/. Ctrl-C stops both.
set -euo pipefail

cd "$(dirname "$0")/.."
DIR="$PWD/.sandbox"
mkdir -p "$DIR/dovecot/run" "$DIR/dovecot/state" "$DIR/dovecot/mail"

command -v mailpit >/dev/null || { echo "Mailpit is not installed (docs/sandbox.md, Install)."; exit 1; }
command -v dovecot >/dev/null || [ -x /usr/sbin/dovecot ] || { echo "Run: sudo apt install dovecot-imapd"; exit 1; }
DOVECOT="$(command -v dovecot || echo /usr/sbin/dovecot)"

if [ ! -f "$DIR/cert.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" \
    -keyout "$DIR/key.pem" -out "$DIR/cert.pem" 2>/dev/null
fi
sed -e "s|@DIR@|$DIR|g" -e "s|@USER@|$(id -un)|g" sandbox/dovecot.conf > "$DIR/dovecot.conf"

"$DOVECOT" -F -c "$DIR/dovecot.conf" &
DOVECOT_PID=$!
trap 'kill $DOVECOT_PID 2>/dev/null' EXIT

mailpit --smtp 127.0.0.1:2525 --listen 127.0.0.1:18025 --database "$DIR/mailpit.db" \
  --smtp-tls-cert "$DIR/cert.pem" --smtp-tls-key "$DIR/key.pem" --smtp-require-starttls --smtp-auth-accept-any
