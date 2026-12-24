#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 server (docs/deploy.md, Free on one server). Run as a user with sudo:
#   bash deploy/setup-server.sh
# Installs Docker, Node 24 with pnpm, PM2 and Caddy, and opens ports 80 and 443. Safe to run again.
set -euo pipefail

if [[ "$(id -u)" -eq 0 ]]; then
  echo "Run this as your normal user (it uses sudo where needed), not as root." >&2
  exit 1
fi

echo "== System packages"
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git iptables-persistent docker.io docker-compose-v2

echo "== Docker for $USER"
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"

echo "== Node 24, pnpm and PM2"
if ! node --version 2>/dev/null | grep -q '^v24\.'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo corepack enable
sudo npm install -g pm2

echo "== Caddy"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi
sudo systemctl enable --now caddy

echo "== Ports 80 and 443"
# Oracle's Ubuntu images reject everything but SSH in iptables; the cloud firewall (security list) is opened separately.
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 5 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
  fi
done
sudo netfilter-persistent save

echo "== Start the apps again after a reboot"
sudo env PATH="$PATH" pm2 startup systemd -u "$USER" --hp "$HOME" >/dev/null

echo
echo "Done. Log out and back in once (so Docker works without sudo), then from the repo folder:"
echo "  pnpm setup:production <your domain>     # writes the settings files"
echo "  bash deploy/deploy.sh                   # builds and starts everything"
