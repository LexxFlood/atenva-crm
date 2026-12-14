#!/usr/bin/env bash
set -Eeuo pipefail

if [[ ${EUID} -ne 0 ]]; then
  printf 'Execute como root.\n' >&2
  exit 1
fi
. /etc/os-release
if [[ ${ID} != ubuntu || ${VERSION_ID} != 24.04 ]]; then
  printf 'Este bootstrap exige Ubuntu 24.04.\n' >&2
  exit 1
fi

umask 077
atenva_bootstrap_log=/var/log/atenva-bootstrap.log
touch "$atenva_bootstrap_log"
chmod 600 "$atenva_bootstrap_log"
trap 'printf "ATENVA_BOOTSTRAP_ERROR line=%s log=%s\n" "$LINENO" "$atenva_bootstrap_log" >&2' ERR
export DEBIAN_FRONTEND=noninteractive
printf 'ATENVA_BOOTSTRAP_STARTED\n'
apt-get -o Acquire::Languages=none update -qq >>"$atenva_bootstrap_log" 2>&1
apt-get install -y --no-install-recommends ca-certificates curl xz-utils caddy >>"$atenva_bootstrap_log" 2>&1
systemctl disable --now caddy >>"$atenva_bootstrap_log" 2>&1
printf 'ATENVA_PACKAGES_READY\n'

case $(dpkg --print-architecture) in
  amd64) atenva_node_arch=x64 ;;
  arm64) atenva_node_arch=arm64 ;;
  *) printf 'Arquitetura não suportada.\n' >&2; exit 1 ;;
esac
atenva_node_tmp=$(mktemp -d /tmp/atenva-node.XXXXXX)
curl -fsSL --retry 2 --connect-timeout 15 https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$atenva_node_tmp/SHASUMS256.txt"
atenva_node_archive=$(awk -v arch="$atenva_node_arch" '$2 ~ ("^node-v24\\.[0-9]+\\.[0-9]+-linux-" arch "\\.tar\\.xz$") {print $2}' "$atenva_node_tmp/SHASUMS256.txt")
if [[ -z $atenva_node_archive || $atenva_node_archive == *$'\n'* ]]; then
  printf 'Não foi possível identificar um único pacote oficial do Node.js 24.\n' >&2
  exit 1
fi
curl -fsSL --retry 2 --connect-timeout 15 "https://nodejs.org/dist/latest-v24.x/$atenva_node_archive" -o "$atenva_node_tmp/$atenva_node_archive"
awk -v file="$atenva_node_archive" '$2 == file {print}' "$atenva_node_tmp/SHASUMS256.txt" > "$atenva_node_tmp/node.sha256"
(cd "$atenva_node_tmp" && sha256sum -c node.sha256)
tar -xJf "$atenva_node_tmp/$atenva_node_archive" -C /opt
atenva_node_directory=${atenva_node_archive%.tar.xz}
for atenva_node_binary in node npm npx; do
  ln -sfn "/opt/$atenva_node_directory/bin/$atenva_node_binary" "/usr/bin/$atenva_node_binary"
done
install -d -m 0755 /opt/atenva/releases /opt/atenva/records
install -m 0644 "$atenva_node_tmp/node.sha256" /opt/atenva/records/node.sha256
rm -rf -- "$atenva_node_tmp"
/usr/bin/node --version
/usr/bin/npm --version
caddy version
printf 'ATENVA_RUNTIME_READY\n'

if ! id -u atenva >/dev/null 2>&1; then
  useradd --system --home-dir /var/lib/atenva --shell /usr/sbin/nologin --create-home atenva
fi
install -d -m 0700 -o atenva -g atenva /var/lib/atenva /var/lib/atenva/backups
install -d -m 0700 /etc/atenva
if [[ -z $(swapon --show=NAME --noheadings) && ! -e /swapfile ]]; then
  fallocate -l 1G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >>"$atenva_bootstrap_log" 2>&1
  swapon /swapfile
  printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
fi
printf 'vm.swappiness=10\n' > /etc/sysctl.d/80-atenva-memory.conf
sysctl -p /etc/sysctl.d/80-atenva-memory.conf >>"$atenva_bootstrap_log" 2>&1
install -d -m 0755 /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=100M\nRuntimeMaxUse=30M\n' > /etc/systemd/journald.conf.d/atenva-limits.conf
systemctl restart systemd-journald
free -m
df -h /
printf 'ATENVA_BOOTSTRAP_DONE\n'
