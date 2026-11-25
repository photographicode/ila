#!/usr/bin/env bash
# Photographicode server setup for a fresh Ubuntu 22.04/24.04 VPS. Safe to re-run (also used for updates).
# Usage (as root or with sudo): bash setup.sh [domain]
#   No domain yet? It defaults to <ip>.sslip.io, which gives free HTTPS without buying a domain.
# Installs: Node 24, Caddy (automatic HTTPS, incl. hotels' own domains), firewall, systemd service, nightly backups.
set -euo pipefail
APP=/opt/photographicode
DATA=/var/lib/photographicode
BK=/var/backups/photographicode
IP=$(curl -fsS4 --max-time 10 https://api.ipify.org || hostname -I | awk '{print $1}')
DOMAIN=${1:-${IP//./-}.sslip.io}
export DEBIAN_FRONTEND=noninteractive

echo "==> Packages"
apt-get update -q
apt-get install -yq curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https sqlite3 ufw
if ! node -v 2>/dev/null | grep -qE '^v(2[4-9]|[3-9][0-9])'; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -yq nodejs
fi
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q && apt-get install -yq caddy
fi

echo "==> App user, files, dependencies"
id pcode >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin pcode
mkdir -p "$DATA" "$BK"
chown -R pcode:pcode "$DATA" "$APP"
chmod 700 "$DATA"
(cd "$APP" && sudo -u pcode HOME="$APP" npm install --omit=dev --no-audit --no-fund --loglevel=error)

echo "==> Service"
cat > /etc/systemd/system/photographicode.service <<EOF
[Unit]
Description=Photographicode QR menu platform
After=network-online.target
Wants=network-online.target

[Service]
User=pcode
WorkingDirectory=$APP
Environment=PORT=4000 PUBLIC_URL=https://$DOMAIN DATA_DIR=$DATA
ExecStart=/usr/bin/node server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA

[Install]
WantedBy=multi-user.target
EOF

echo "==> HTTPS (Caddy)"
# Hotels' own domains get certificates on demand, but only if the app says that domain belongs to a hotel.
cat > /etc/caddy/Caddyfile <<EOF
{
	on_demand_tls {
		ask http://127.0.0.1:4000/api/tls-ok
	}
}

$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:4000
}

https:// {
	tls {
		on_demand
	}
	encode gzip
	reverse_proxy 127.0.0.1:4000
}
EOF

echo "==> Firewall"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

echo "==> Nightly backups (03:15, keep 14 days)"
cat > /etc/cron.d/photographicode-backup <<EOF
15 3 * * * root sqlite3 $DATA/ila.db ".backup '$BK/db-\$(date +\%F).db'" && tar -czf $BK/uploads-\$(date +\%F).tgz -C $DATA uploads && find $BK -type f -mtime +14 -delete
EOF

systemctl daemon-reload
systemctl enable --now photographicode >/dev/null
systemctl restart photographicode
systemctl reload caddy || systemctl restart caddy

for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:4000/ && break; sleep 1; done
echo
echo "==> Done: https://$DOMAIN"
[ -f "$DATA/ADMIN-LOGIN.txt" ] && { echo "Super-admin login (change it after first sign-in):"; sed 's#http://localhost:4000#https://'"$DOMAIN"'#' "$DATA/ADMIN-LOGIN.txt"; }
