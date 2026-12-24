#!/usr/bin/env bash
# Pregătește un server Ubuntu 24.04 pentru magazin: Docker (din depozitul oficial), cron, firewall (SSH, 80, 443), 2 GB de
# swap și un utilizator obișnuit cu acces la Docker. Se poate rula de oricâte ori. NU modifică configurația SSH și deschide
# porturile SSH în firewall ÎNAINTE de a-l porni, ca să nu te încuie afară.
set -euo pipefail

usage() {
  cat <<'TEXT'
Folosire: (ca root) ./scripts/prepare-server.sh [opțiuni]

  --user NUME        utilizatorul care va administra magazinul (implicit «magazin»); primește cheile SSH ale lui root
  --swap-gb N        mărimea fișierului de swap (implicit 2)
  --no-swap          nu atinge swap-ul
  --no-firewall      nu atinge firewall-ul
  --help             acest mesaj
TEXT
}

info() { printf '%s\n' "$*"; }
fail() {
  printf 'Eroare: %s\n' "$*" >&2
  exit 1
}

NEW_USER="magazin"
SWAP_GB=2
SWAP=1
FIREWALL=1
while [ $# -gt 0 ]; do
  case "$1" in
    --user)
      [ $# -ge 2 ] || fail "--user cere o valoare"
      NEW_USER="$2"
      shift 2
      ;;
    --swap-gb)
      [ $# -ge 2 ] || fail "--swap-gb cere o valoare"
      SWAP_GB="$2"
      shift 2
      ;;
    --no-swap) SWAP=0; shift ;;
    --no-firewall) FIREWALL=0; shift ;;
    --help | -h)
      usage
      exit 0
      ;;
    *)
      printf 'Opțiune necunoscută: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
done
[[ "$NEW_USER" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || fail "Numele de utilizator «$NEW_USER» nu e valid (litere mici, cifre, - sau _)."
[[ "$SWAP_GB" =~ ^[1-9][0-9]?$ ]] || fail "--swap-gb cere un număr între 1 și 99."
[ "$(id -u)" = "0" ] || fail "Rulează ca root (de exemplu: sudo ./scripts/prepare-server.sh)."
[ -r /etc/os-release ] || fail "Nu pot citi /etc/os-release."
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || fail "Scriptul e făcut pentru Ubuntu (aici: ${ID:-necunoscut})."
[ "${VERSION_ID:-}" = "24.04" ] || info "Atenție: scriptul e verificat pentru Ubuntu 24.04 (aici: ${VERSION_ID:-necunoscut})."

export DEBIAN_FRONTEND=noninteractive
info "1. Pachete de bază..."
apt-get update -q
apt-get install -y -q ca-certificates curl cron openssl ufw openssh-client >/dev/null

info "2. Docker..."
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  info "   Docker e deja instalat: $(docker --version)"
else
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' \
    "$(dpkg --print-architecture)" "${VERSION_CODENAME:?lipsește VERSION_CODENAME}" >/etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
fi
if command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  systemctl enable --now docker cron >/dev/null
fi

info "3. Utilizatorul «$NEW_USER»..."
if id "$NEW_USER" >/dev/null 2>&1; then
  info "   există deja"
else
  adduser --disabled-password --gecos "" "$NEW_USER" >/dev/null
fi
usermod -aG docker "$NEW_USER"
HOME_DIR="$(getent passwd "$NEW_USER" | cut -d : -f 6)"
install -d -m 700 -o "$NEW_USER" -g "$NEW_USER" "$HOME_DIR/.ssh"
AUTHORIZED="$HOME_DIR/.ssh/authorized_keys"
touch "$AUTHORIZED"
if [ -s /root/.ssh/authorized_keys ]; then
  # adaugă doar cheile care lipsesc; nu scoate nimic
  while IFS= read -r key || [ -n "$key" ]; do
    [ -n "$key" ] || continue
    grep -qxF -- "$key" "$AUTHORIZED" || printf '%s\n' "$key" >>"$AUTHORIZED"
  done </root/.ssh/authorized_keys
else
  info "   ATENȚIE: root nu are chei SSH în /root/.ssh/authorized_keys. Pune cheia ta publică în $AUTHORIZED,"
  info "   altfel nu te vei putea conecta cu utilizatorul «$NEW_USER» (contul nu are parolă)."
fi
chown "$NEW_USER:$NEW_USER" "$AUTHORIZED"
chmod 600 "$AUTHORIZED"

info "4. Swap..."
if [ "$SWAP" -eq 0 ]; then
  info "   sărit (--no-swap)"
elif [ -n "$(swapon --show --noheadings 2>/dev/null || true)" ]; then
  info "   există deja swap: nu îl schimb"
else
  if [ ! -f /swapfile ]; then
    fallocate -l "${SWAP_GB}G" /swapfile
    chmod 600 /swapfile
    mkswap /swapfile >/dev/null
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
  info "   am adăugat ${SWAP_GB} GB"
fi

info "5. Firewall..."
if [ "$FIREWALL" -eq 0 ]; then
  info "   sărit (--no-firewall)"
else
  # toate porturile pe care poate asculta SSH: 22, cele din configurație, cele pe care ascultă acum și cel al sesiunii curente
  PORTS="22"
  PORTS+=" $(sshd -T 2>/dev/null | awk '$1 == "port" {print $2}' || true)"
  PORTS+=" $(ss -H -tlnp 2>/dev/null | awk '/"sshd"/ {n = split($4, a, ":"); print a[n]}' || true)"
  if [ -n "${SSH_CONNECTION:-}" ]; then PORTS+=" $(awk '{print $4}' <<<"$SSH_CONNECTION")"; fi
  ssh_ports="$(tr ' ' '\n' <<<"$PORTS" | grep -E '^[0-9]{1,5}$' | sort -un | tr '\n' ' ' || true)"
  ssh_ports="${ssh_ports% }"
  for port in $ssh_ports; do
    ufw allow "$port/tcp" >/dev/null
  done
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw --force enable >/dev/null
  info "   pornit: SSH ($ssh_ports), 80, 443. Baza de date și Redis nu sunt publicate în afara Docker."
fi

info ""
info "Server pregătit. Verifică, într-o fereastră NOUĂ (fără să o închizi pe aceasta): ssh $NEW_USER@<adresa serverului>"
