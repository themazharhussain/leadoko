# Points this terminal at the local mail sandbox (docs/sandbox.md): `source sandbox/env.sh`, then the usual npm
# commands. Everything else still comes from .env.local; these win because the shell's settings beat the file.
# Only the database name changes, so the sandbox never writes to leadoko_dev.

_local_url="$(grep -E '^DATABASE_URL=' .env.local | head -1 | cut -d= -f2- | sed 's/[[:space:]]*#.*$//')"
export DATABASE_URL="$(printf '%s' "$_local_url" | sed -E 's#/[a-z_]+(\?|$)#/leadoko_sandbox\1#')"
unset _local_url
# A queue database of its own, so sandbox jobs never mix with the laptop's usual ones.
export VALKEY_URL="redis://localhost:6380/5"
export APP_ENV=local
export MAIL_ALLOW_PRIVATE_HOSTS=true
export MAIL_TLS_INSECURE=true
export SENDING_DISABLED=false
export PAID_CALLS_DISABLED=true
export PATH="$HOME/.local/bin:$PATH"
echo "Sandbox: $(printf '%s' "$DATABASE_URL" | sed -E 's#^.*/([a-z_]+)(\?.*)?$#\1#'), mail on localhost (Mailpit http://localhost:18025)"
