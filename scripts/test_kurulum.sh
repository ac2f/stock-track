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
  *" down"*) [ -z "${DOWN_HATA:-}" ] || exit 1; case "$*" in *" -v"*) rm -r "${KOK:?}"/vol/*;; esac ;;
  "volume rm "*) rmdir "$KOK/vol/$3" ;;
  "inspect stocktrack-api"*) [ -n "${BAGLAR:-}" ] && echo "$BAGLAR" ;;
  inspect*) echo x_pgdata ;;
  "volume ls"*api_backups*) [ -f "$KOK/vol/x_api_backups/kurulum-ayarlari.env" ] && echo x_api_backups ;;
  create*) echo gecici ;;
  "cp gecici:/b/"*) cp "$KOK/vol/x_api_backups/${2##*/}" "$3" ;;
  "cp stocktrack-api:/app/backups ./"*) mkdir "$3"; echo ESKI > "$3/backup-key.priv.pem" ;;
  "cp ./yedek-kurtarma-"*) cp "$2"/* "$KOK/vol/x_api_backups/" ;;
  "cp stocktrack-api:/app/backups/"*) cp "$KOK/vol/x_api_backups/${2##*/}" "$3" ;;
  "cp backend/.env "*) cp "$2" "$KOK/vol/x_api_backups/${3##*/}" ;;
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

J="$(grep ^JWT_REFRESH_SECRET "$T/backend/.env")"; rm "$T/backend/.env"; kos
bak "kaybolan backend/.env yedek birimindeki kopyadan geri gelir (gizli anahtarlar aynı)" 'grep -qxF "$J" "$T/backend/.env"'
BAGLAR="/app/files" kos
bak "birimsiz eski konteynerin yedek anahtarı güncellemeden önce kalıcı birime taşınır" 'grep -q ESKI "$T/vol/x_api_backups/backup-key.priv.pem" && grep -q ESKI "$T/yedek-anahtari.pem"'
echo YENI > "$T/vol/x_api_backups/backup-key.priv.pem"; BAGLAR="/app/backups /app/files" kos
bak "değişen anahtar eskisinin üzerine yazılmaz; birim bağlıysa taşıma yapılmaz" 'grep -q YENI "$T/yedek-anahtari.pem" && grep -q ESKI "$T"/yedek-anahtari-eski-*.pem && [ "$(ls -d "$T"/yedek-kurtarma-* | wc -l)" = 1 ]'
exit $FAIL
