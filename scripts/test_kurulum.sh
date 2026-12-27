#!/usr/bin/env bash
# install.sh denemesi: gerçek Docker gerekmez (sahte docker, geçici klasör).  Çalıştırma: bash scripts/test_kurulum.sh
set -uo pipefail
R="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "${T:?}"' EXIT
mkdir -p "$T/bin" "$T/vol/x_pgdata" "$T/vol/x_api_backups" "$T/backend"
cp "$R/install.sh" "$T/"; cp "$R/backend/.env.example" "$T/backend/"
cat > "$T/bin/docker" <<'D'
#!/usr/bin/env bash
case "$*" in
  *" down"*) [ -z "${DOWN_HATA:-}" ] || exit 1; case "$*" in *" -v"*) rmdir "$KOK"/vol/*;; esac ;;
  "volume rm "*) rmdir "$KOK/vol/$3" ;;
  inspect*) echo x_pgdata ;;
  *" logs"*) echo "${LOG:-basliyor}" ;;
esac
D
printf '#!/bin/sh\necho "${KOD:-200}"\n' > "$T/bin/curl"; printf '#!/bin/sh\n' > "$T/bin/sleep"; chmod +x "$T"/bin/*
export KOK="$T"; FAIL=0
kos() { (cd "$T" && PATH="$T/bin:$PATH" bash ./install.sh "$@" > cikti 2>&1); }
bak() { if eval "$2"; then echo "✓ $1"; else echo "✗ $1"; FAIL=1; fi; }

kos; P1="$(grep REDIS_PASSWORD "$T/.env")"
echo 'DOMAIN=stok.ornek.com' >> "$T/.env"; kos
bak "güncelleme elle eklenen ayarı ve Redis parolasını korur" 'grep -q "^DOMAIN=stok.ornek.com$" "$T/.env" && grep -qxF "$P1" "$T/.env"'
DOWN_HATA=1 kos --reset; C=$?
bak "servisler durmazsa hiçbir birim silinmez ve hata verir" '[ $C -ne 0 ] && [ -d "$T/vol/x_pgdata" ]'
KOD=503 kos; C=$?
bak "API geç açılınca sıfırlama önerilmez" '[ $C -ne 0 ] && ! grep -q -- "--reset" "$T/cikti"'
KOD=503 LOG="password authentication failed" kos
bak "parola uyuşmazlığında çözüm yazılır" 'grep -q "DB_PASSWORD" "$T/cikti"'
kos --reset; C=$?
bak "--reset yalnız veritabanını siler, yedekler kalır" '[ $C -eq 0 ] && [ ! -d "$T/vol/x_pgdata" ] && [ -d "$T/vol/x_api_backups" ]'
exit $FAIL
