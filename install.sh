#!/usr/bin/env bash
# ───────────────────────────────────────────────────────────────────────────
# StockTrack ERP — TEK KOMUTLA otomatik kurulum (Linux / macOS)
#
#   ./install.sh            normal kurulum/güncelleme (veri korunur)
#   ./install.sh --reset    veritabanını SIFIRLAYIP yeniden kurar (veri SİLİNİR; yedek klasörü kalır)
#
# Yaptıkları:
#   • Docker'ı kontrol eder.
#   • backend/.env yoksa örnekten üretir; güçlü JWT secret'ları atar.
#   • Kök .env'i (compose ↔ Postgres ↔ API aynı DB bilgisi) yazar.
#   • Tüm servisleri (Postgres + API + Web) derleyip başlatır.
#   • API'nin gerçekten hazır (DB bağlı + şema + OWNER tohumlandı) olmasını bekler.
#   • Erişim adresini ve giriş bilgilerini yazdırır.
# ───────────────────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")"

RESET=0
[ "${1:-}" = "--reset" ] && RESET=1

say()  { printf '\033[1;36m%s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }
err()  { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; }

say "StockTrack ERP — otomatik kurulum başlıyor…"

# 1) Docker ─────────────────────────────────────────────────────────────────
if ! command -v docker >/dev/null 2>&1; then
  err "Docker bulunamadı. Kurun: https://docs.docker.com/get-docker/"; exit 1
fi
if ! docker info >/dev/null 2>&1; then
  err "Docker çalışmıyor. Docker servisini/Docker Desktop'ı başlatıp tekrar deneyin."; exit 1
fi
if docker compose version >/dev/null 2>&1; then COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then COMPOSE="docker-compose"
else err "docker compose bulunamadı."; exit 1; fi
ok "Docker hazır ($COMPOSE)."

PROD="$COMPOSE -f docker-compose.prod.yml"

# 2) Yardımcılar ────────────────────────────────────────────────────────────
rand() {
  if command -v openssl >/dev/null 2>&1; then openssl rand -hex 32
  else head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; fi
}
set_env() {
  local f="$1" k="$2" v="$3" tmp found=0; tmp="$(mktemp)"
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in "$k="*) printf '%s=%s\n' "$k" "$v"; found=1 ;; *) printf '%s\n' "$line" ;; esac
  done < "$f" > "$tmp"
  [ "$found" -eq 0 ] && printf '%s=%s\n' "$k" "$v" >> "$tmp"
  mv "$tmp" "$f"
}
get_env() { grep -E "^$2=" "$1" 2>/dev/null | head -n1 | cut -d= -f2- || true; }

# 3) backend/.env ───────────────────────────────────────────────────────────
# NOT: Postgres yalnızca Docker ağı içinde erişilebilir (host'a açık DEĞİL), bu
# nedenle DB parolası sabit/deterministik bırakılır — böylece kalıcı volume ile
# .env arasında parola uyuşmazlığı (bağlantı hatası) hiç oluşmaz. JWT secret'ları
# güvenlik açısından kritik olduğundan rastgele üretilir.
PROJECT="$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-')"
volume() { docker volume ls -q --filter label=com.docker.compose.project="$PROJECT" --filter label=com.docker.compose.volume="$1" | head -n1; }

# Proje klasörü yenilenmiş ve ayar dosyası kaybolmuşsa yedek birimindeki kopyası geri konur: yeni gizli anahtar
# üretilseydi iki adımlı doğrulama ve kayıtlı bağlantılar çözülemezdi.
NEWENV=0
if [ ! -f backend/.env ] && BVOL="$(volume api_backups)" && [ -n "$BVOL" ]; then
  if CID="$(docker create -v "$BVOL:/b" postgres:16-alpine 2>/dev/null)" && [ -n "$CID" ]; then
    docker cp "$CID:/b/kurulum-ayarlari.env" backend/.env >/dev/null 2>&1 && { chmod 600 backend/.env; ok "backend/.env kayıptı; yedek birimindeki kopyası geri kondu."; }
    docker rm "$CID" >/dev/null 2>&1 || true
  fi
  [ -f backend/.env ] || warn "backend/.env kayıp ve kopyası yok: yeni gizli anahtarlar üretilecek (iki adımlı doğrulama yeniden kurulmalı)."
fi
if [ ! -f backend/.env ]; then
  NEWENV=1
  cp backend/.env.example backend/.env
  set_env backend/.env NODE_ENV production
  set_env backend/.env DB_SYNCHRONIZE true
  set_env backend/.env JWT_ACCESS_SECRET "$(rand)"
  set_env backend/.env JWT_REFRESH_SECRET "$(rand)"
  # Sistem sahibi parolası: herkesin bildiği örnek parola yerine rastgele (kurulum sonunda gösterilir).
  set_env backend/.env SEED_OWNER_PASSWORD "$(rand | cut -c1-16)"
  ok "backend/.env üretildi (güçlü JWT secret'ları ve sistem sahibi parolası atandı)."
else
  ok "backend/.env zaten var — korunuyor."
  # Oturum süresi eski varsayılandaysa (7 gün) yeni varsayılana (30 gün) geçer; elle verilmiş başka değer korunur.
  [ "$(get_env backend/.env JWT_REFRESH_EXPIRES_IN)" = "7d" ] && set_env backend/.env JWT_REFRESH_EXPIRES_IN 30d
  # Eski kurulumlarda örnek parola kalmış olabilir: uyar (değiştirilmesi sistem sahibine kalır).
  if [ "$(get_env backend/.env SEED_OWNER_PASSWORD)" = "Owner123!" ]; then
    warn "SEED_OWNER_PASSWORD hâlâ örnek değer (Owner123!). Giriş yapıp Ekip ekranından sistem sahibi parolasını değiştirin."
  fi
fi

# 4) Kök .env (compose Postgres bilgisi = backend/.env) ─────────────────────
DBPASS="$(get_env backend/.env DB_PASSWORD)";  DBPASS="${DBPASS:-stocktrack}"
DBUSER="$(get_env backend/.env DB_USERNAME)";  DBUSER="${DBUSER:-stocktrack}"
DBNAME="$(get_env backend/.env DB_NAME)";      DBNAME="${DBNAME:-stocktrack}"
# Redis parolası: varsa korunur (değişirse Redis ile API arasındaki bağ kopar), yoksa üretilir.
[ -f .env ] || echo "# Docker Compose interpolation (Postgres, Redis) — backend/.env ile EŞLEŞMELİ." > .env
REDISPASS="$(get_env .env REDIS_PASSWORD)"
REDISPASS="${REDISPASS:-$(rand)}"
# Yalnız bu dört satır yazılır: elle eklenen ayarlar (DOMAIN, VITE_API_URL, REDIS_MAXMEMORY …) korunur.
set_env .env DB_USERNAME "$DBUSER"
set_env .env DB_PASSWORD "$DBPASS"
set_env .env DB_NAME "$DBNAME"
set_env .env REDIS_PASSWORD "$REDISPASS"
ok "Kök .env yazıldı (compose ↔ API eşleşmesi)."

# 5) --reset: veritabanını sıfırla (.env dosyaları hazır olmalı: compose onlarsız çalışmaz) ──────────────────────────────────────────
if [ "$RESET" -eq 1 ]; then
  warn "--reset: mevcut veritabanı (volume) ve container'lar siliniyor…"
  # Yalnız veritabanı birimi silinir. `down -v` KULLANILMAZ: yedek birimini (api_backups) ve içindeki yedek
  # şifreleme anahtarını da silerdi; veri bir daha geri getirilemezdi.
  VOL="$(docker inspect stocktrack-postgres --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' 2>/dev/null || true)"
  [ -n "$VOL" ] || VOL="$(docker volume ls -q --filter label=com.docker.compose.project="$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_-')" --filter label=com.docker.compose.volume=pgdata | head -n1)"
  if ! $PROD down --remove-orphans; then
    err "Servisler durdurulamadı; hiçbir şey silinmedi. Yukarıdaki hataya bakın."; exit 1
  fi
  if [ -z "$VOL" ]; then
    warn "Silinecek veritabanı birimi bulunamadı (ilk kurulum olabilir); devam ediliyor."
  elif docker volume rm "$VOL" >/dev/null; then
    ok "Veritabanı silindi ($VOL). Yedek klasörü korundu."
  else
    err "Veritabanı birimi silinemedi: $VOL"; exit 1
  fi
fi

# 6) Derle + başlat ─────────────────────────────────────────────────────────
say "İmajlar derleniyor ve servisler başlatılıyor (ilk sefer birkaç dakika sürebilir)…"
# İmajlar sırayla derlenir (iki imaj aynı anda internetten paket indirince kararsız
# ağlarda zaman aşımı oluşuyordu) ve başarısız olursa 3 kez denenir; indirilenler
# derleme önbelleğinde kalır, her deneme kaldığı yerden devam eder.
export COMPOSE_PARALLEL_LIMIT=1
BUILT=0
for try in 1 2 3; do
  if $PROD build; then BUILT=1; break; fi
  [ "$try" -lt 3 ] && { warn "Derleme başarısız oldu (deneme $try/3). 15 sn sonra yeniden denenecek…"; sleep 15; }
done
if [ "$BUILT" -ne 1 ]; then
  err "İmajlar derlenemedi. Docker içinden internet erişimi denetleniyor…"
  if docker run --rm node:20-alpine node -e "fetch('https://registry.npmjs.org/-/ping',{signal:AbortSignal.timeout(20000)}).then(r=>{console.log('npm kayıt sunucusu: HTTP '+r.status);process.exit(r.ok?0:1)}).catch(e=>{console.log('ULAŞILAMADI: '+((e.cause&&e.cause.code)||e.message));process.exit(1)})"; then
    warn "İnternet erişimi var görünüyor; hata ağınızdan değil, derlemeden geliyor. Yukarıdaki ilk 'error' satırına bakın."
  else
    warn "Docker, npm kayıt sunucusuna ulaşamıyor (internet/DNS). Deneyin: Docker Engine ayarına"
    warn '  "dns": ["8.8.8.8", "1.1.1.1"]  ekleyin (Docker Desktop > Settings > Docker Engine), VPN/proxy/güvenlik'
    warn "  duvarını kapatın, sonra ./install.sh'i yeniden çalıştırın (indirilenler önbellekte kalır)."
  fi
  exit 1
fi
# Eski kurulumda yedek klasörü kalıcı birime bağlı değilse yedekler ve anahtar eski konteynerin içindedir; konteyner
# yenilenince silinirdi. Önce dışarı alınır, API açılmadan kalıcı birime konur.
MOUNTS="$(docker inspect stocktrack-api --format '{{range .Mounts}}{{.Destination}} {{end}}' 2>/dev/null)" && case " $MOUNTS " in
  *" /app/backups "*) ;;
  *)
    OLD="yedek-kurtarma-$(date +%Y%m%d-%H%M%S)"
    if docker cp stocktrack-api:/app/backups "./$OLD" >/dev/null 2>&1; then
      chmod 700 "./$OLD"
      $PROD up --no-start
      docker cp "./$OLD/." stocktrack-api:/app/backups || { err "Eski yedekler ve anahtar kalıcı klasöre konamadı. Kopyaları duruyor: $OLD"; exit 1; }
      ok "Eski yedekler ve şifre çözme anahtarı kalıcı klasöre taşındı (kopyası: $OLD)."
    else
      warn "Eski konteynerde taşınacak yedek bulunamadı."
    fi
    ;;
esac || true
$PROD up -d
ok "Container'lar başlatıldı."

# 7) API hazır olana kadar bekle (DB bağlı + şema + OWNER tohumlandı) ────────
say "API'nin hazır olması bekleniyor…"
HEALTH="http://localhost:3000/api/v1/health"
READY=0
# Güncellemede önce tam yedek alınır, sonra şema yenilenir; büyük veritabanında dakikalar sürer (en çok 10 dk).
for i in $(seq 1 300); do
  [ "$i" -eq 45 ] && say "Sürüyor: güncellemede önce yedek alınır, büyük veritabanında birkaç dakika sürebilir…"
  if command -v curl >/dev/null 2>&1; then
    code="$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH" 2>/dev/null || echo 000)"
  elif command -v wget >/dev/null 2>&1; then
    code="$(wget -q -O /dev/null -S "$HEALTH" 2>&1 | awk '/HTTP\//{print $2; exit}' || echo 000)"
  else code="skip"; fi
  if [ "$code" = "200" ] || [ "$code" = "skip" ]; then READY=1; break; fi
  sleep 2
done

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
[ -z "${IP:-}" ] && IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
IP="${IP:-localhost}"
OEMAIL="$(get_env backend/.env SEED_OWNER_EMAIL)";    OEMAIL="${OEMAIL:-owner@stocktrack.local}"
OPASS="$(get_env backend/.env SEED_OWNER_PASSWORD)";  OPASS="${OPASS:-Owner123!}"

if [ "$READY" -ne 1 ]; then
  err "API beklenen sürede yanıt vermedi. Son API kayıtları:"
  LOGS="$($PROD logs --tail=40 api 2>&1 || true)"
  printf '%s\n' "$LOGS"
  case "$LOGS" in
    *"password authentication failed"*) cat <<EOF

Veritabanı parolası, daha önceki bir kurulumdan kalan veritabanıyla uyuşmuyor. Verileriniz duruyor.
  • Veriler gerekliyse: eski kurulumun backend/.env dosyasındaki DB_PASSWORD değerini yazıp yeniden çalıştırın.
  • Gerekli değilse:    ./install.sh --reset   (veritabanındaki HER ŞEY silinir)
EOF
    ;;
    *) cat <<EOF

Verileriniz duruyor. API hâlâ açılıyor olabilir; birkaç dakika sonra bakın:
  $PROD logs --tail=40 api
Açılmıyorsa yukarıdaki ilk hata satırını iletin.
EOF
    ;;
  esac
  exit 1
fi
ok "API hazır."

# Ayarların kopyası yedek birimine, yedek anahtarının kopyası bu klasöre: biri silinse öteki kalır.
docker cp backend/.env stocktrack-api:/app/backups/kurulum-ayarlari.env >/dev/null 2>&1 || warn "Ayar dosyasının kopyası alınamadı."
KEYTMP="$(mktemp)"
if docker cp stocktrack-api:/app/backups/backup-key.priv.pem "$KEYTMP" >/dev/null 2>&1 && [ -s "$KEYTMP" ]; then
  # Eski anahtar başka yedekleri açabilir: farklıysa üzerine yazılmaz, yanında saklanır.
  if [ -f yedek-anahtari.pem ] && ! cmp -s "$KEYTMP" yedek-anahtari.pem; then mv yedek-anahtari.pem "yedek-anahtari-eski-$(date +%Y%m%d-%H%M%S).pem"; fi
  cp "$KEYTMP" yedek-anahtari.pem && chmod 600 yedek-anahtari.pem
  ok "Yedek anahtarının kopyası: yedek-anahtari.pem (bu bilgisayar dışında da saklayın)."
else
  warn "Yedek anahtarının kopyası alınamadı; Ayarlar › Veritabanı yedekleme ekranından indirin."
fi
rm -f "$KEYTMP"

# 8) İlk hesap/varsayılanları kesinleştir (idempotent + görünür) ─────────────
say "İlk kullanıcı ve varsayılanlar kontrol ediliyor…"
$PROD run --rm api node dist/database/seed.js || warn "Tohumlama adımı uyarı verdi — yukarıdaki kayıtlara bakın."

# Var olan kurulumda dosyadaki parola yalnız ilk açılışın parolasıdır; sonradan değiştirilmişse geçmez.
[ "$NEWENV" -eq 1 ] || OPASS="$OPASS   (ilk kurulum parolası; değiştirdiyseniz kendi parolanız)"

cat <<EOF

============================================================
 Kurulum tamamlandı! 🎉
 Arayüz : http://$IP/            (bu bilgisayar: http://localhost/)
 API    : http://$IP:3000/api
 Giriş  : $OEMAIL  /  $OPASS
------------------------------------------------------------
 Durdur : $PROD down
 Başlat : $PROD up -d
 Sıfırla: ./install.sh --reset   (veritabanını siler, yedekler kalır)
============================================================
EOF
