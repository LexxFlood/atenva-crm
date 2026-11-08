#!/usr/bin/env bash
set -Eeuo pipefail
[[ ${EUID} -eq 0 ]] || { printf 'Execute como root.\n' >&2; exit 1; }
# Official release metadata was checked on 2026-11-08; apt's older Caddy stays intact.
atenva_caddy_version=2.11.9
atenva_caddy_sha=5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb
atenva_caddy_temp=$(mktemp -d /tmp/atenva-caddy.XXXXXX)
trap 'rm -rf -- "$atenva_caddy_temp"' EXIT
umask 077
curl -fsSL --retry 2 --connect-timeout 15 \
  "https://github.com/caddyserver/caddy/releases/download/v${atenva_caddy_version}/caddy_${atenva_caddy_version}_linux_amd64.tar.gz" \
  -o "$atenva_caddy_temp/caddy.tar.gz"
printf '%s  %s\n' "$atenva_caddy_sha" "$atenva_caddy_temp/caddy.tar.gz" | sha256sum -c -
tar -xzf "$atenva_caddy_temp/caddy.tar.gz" -C "$atenva_caddy_temp" caddy
install -d -m 0755 /opt/atenva/bin /etc/systemd/system/caddy.service.d
install -m 0755 "$atenva_caddy_temp/caddy" "/opt/atenva/bin/caddy-${atenva_caddy_version}"
cat > /etc/systemd/system/caddy.service.d/atenva-ip.conf <<'ATENVA_CADDY_UNIT'
[Service]
EnvironmentFile=/etc/atenva/caddy.env
ExecStart=
ExecStart=/opt/atenva/bin/caddy-2.11.9 run --config /etc/caddy/Caddyfile
ExecReload=
ExecReload=/opt/atenva/bin/caddy-2.11.9 reload --config /etc/caddy/Caddyfile --force
ATENVA_CADDY_UNIT
chmod 644 /etc/systemd/system/caddy.service.d/atenva-ip.conf
systemctl daemon-reload
"/opt/atenva/bin/caddy-${atenva_caddy_version}" version
printf 'Caddy instalado; configurar IP, rede e serviço antes de iniciar.\n'
