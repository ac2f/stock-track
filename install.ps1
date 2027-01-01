# ───────────────────────────────────────────────────────────────────────────
# StockTrack ERP — TEK KOMUTLA otomatik kurulum (Windows / PowerShell)
#
#   Çift tıkla:  install.bat                (normal kurulum/güncelleme)
#   Sıfırlama :  install.bat --reset        (veritabanını SİLER, baştan kurar; yedekler kalır)
#   veya:        powershell -ExecutionPolicy Bypass -File install.ps1 [-Reset]
#
# Docker Desktop kurulu ve ÇALIŞIR olmalıdır. Gerisini script halleder.
# ───────────────────────────────────────────────────────────────────────────
# -Sessiz: ihub'in kullandigi kip. Enter beklemez, parola yazmaz; -Reset ile birlikte calismaz.
param([switch]$Reset, [switch]$Sessiz)
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

if ($Sessiz -and $Reset) { Write-Host '-Sessiz ile -Reset birlikte kullanilamaz.'; exit 1 }
function Wait-Enter($m) { if (-not $Sessiz) { Read-Host $m | Out-Null } }
function Say($m) { Write-Host $m -ForegroundColor Cyan }
function Ok($m)  { Write-Host "[OK] $m" -ForegroundColor Green }
function Warn($m){ Write-Host "[!] $m" -ForegroundColor Yellow }
function Fail($m){ Write-Host "[HATA] $m" -ForegroundColor Red }

function Write-Utf8NoBom($path, $lines) {
  $enc = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines($path, $lines, $enc)
}
function New-Secret([int]$bytes = 32) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  ($b | ForEach-Object { $_.ToString('x2') }) -join ''
}
function Set-EnvValue($file, $key, $val) {
  $lines = @(Get-Content -LiteralPath $file -Encoding UTF8)
  $done = $false
  $out = @(foreach ($l in $lines) {
    if ($l -match "^$([regex]::Escape($key))=") { "$key=$val"; $done = $true } else { $l }
  })
  if (-not $done) { $out += "$key=$val" }
  Write-Utf8NoBom $file @($out)
}
function Get-EnvValue($file, $key) {
  if (-not (Test-Path $file)) { return '' }
  $line = Get-Content -LiteralPath $file -Encoding UTF8 |
    Where-Object { $_ -match "^$([regex]::Escape($key))=" } | Select-Object -First 1
  if ($line) { return ($line -replace "^$([regex]::Escape($key))=", '') }
  return ''
}

# Derleme basarisiz olunca: sorun internet mi, baska bir sey mi? Docker'in ICINDEN
# npm kayit sunucusuna ulasmayi dener ve duruma gore ne yapilacagini soyler.
function Show-BuildHelp {
  Write-Host ''
  Say 'Docker icinden internet erisimi denetleniyor...'
  $js = "fetch('https://registry.npmjs.org/-/ping',{signal:AbortSignal.timeout(20000)}).then(r=>{console.log('npm kayit sunucusu: HTTP '+r.status);process.exit(r.ok?0:1)}).catch(e=>{console.log('ULASILAMADI: '+((e.cause&&e.cause.code)||e.message));process.exit(1)})"
  docker run --rm node:20-alpine node -e $js
  if ($LASTEXITCODE -eq 0) {
    Warn 'Internet erisimi var gorunuyor; hata aginizdan degil, derlemeden geliyor.'
    Write-Host 'Yukaridaki ilk "error" satirina bakin ve o satiri bize iletin.' -ForegroundColor Yellow
  } else {
    Warn 'Docker, npm kayit sunucusuna ulasamiyor (internet/DNS sorunu). Sirayla deneyin:'
    Write-Host '  1) Docker Desktop > Settings > Docker Engine, JSON icine su satiri ekleyin:' -ForegroundColor Yellow
    Write-Host '       "dns": ["8.8.8.8", "1.1.1.1"]' -ForegroundColor White
    Write-Host '     (virgulle ayirmayi unutmayin) > Apply & restart' -ForegroundColor Yellow
    Write-Host '  2) VPN, proxy veya antivirus guvenlik duvari aciksa kapatip deneyin.' -ForegroundColor Yellow
    Write-Host '     Kurumsal proxy varsa: Docker Desktop > Settings > Resources > Proxies.' -ForegroundColor Yellow
    Write-Host '  3) Mumkunse Wi-Fi yerine kablolu baglanti kullanin.' -ForegroundColor Yellow
    Write-Host '  4) install.bat dosyasini yeniden calistirin. Indirilenler onbellekte kalir,' -ForegroundColor Yellow
    Write-Host '     kurulum kaldigi yerden devam eder.' -ForegroundColor Yellow
  }
}

# --reset argümanı (bat üzerinden gelebilir)
if ($args -contains '--reset') { $Reset = $true }

Say 'StockTrack ERP - otomatik kurulum basliyor...'

# 1) Docker
try { docker version | Out-Null } catch {
  Fail 'Docker bulunamadi. Docker Desktop kurun: https://www.docker.com/products/docker-desktop/'
  Wait-Enter 'Cikmak icin Enter'; exit 1
}
$dockerUp = $false; try { docker info | Out-Null; $dockerUp = ($LASTEXITCODE -eq 0) } catch { }
if (-not $dockerUp) {
  Fail 'Docker calismiyor. Docker Desktop uygulamasini baslatip tekrar deneyin.'
  Wait-Enter 'Cikmak icin Enter'; exit 1
}
Ok 'Docker hazir.'
$prod = @('compose', '-f', 'docker-compose.prod.yml')

# 3) backend/.env  (Postgres host'a acik degil → DB parolasi sabit; JWT rastgele)
$project = ((Split-Path -Leaf (Get-Location).Path).ToLowerInvariant() -replace '[^a-z0-9_-]', '')
# Proje klasoru yenilenmis ve ayar dosyasi kaybolmussa yedek birimindeki kopyasi geri konur: yeni gizli anahtar
# uretilseydi iki adimli dogrulama ve kayitli baglantilar cozulemezdi.
if (-not (Test-Path 'backend/.env')) {
  $bvol = docker volume ls -q --filter "label=com.docker.compose.project=$project" --filter 'label=com.docker.compose.volume=api_backups' | Select-Object -First 1
  if ($bvol) {
    $tmpc = docker create -v "${bvol}:/b" postgres:16-alpine | Select-Object -Last 1
    if ($tmpc) { docker cp "${tmpc}:/b/kurulum-ayarlari.env" 'backend/.env'; docker rm $tmpc | Out-Null }
    if (Test-Path 'backend/.env') { Ok 'backend/.env kayipti; yedek birimindeki kopyasi geri kondu.' }
    else { Warn 'backend/.env kayip ve kopyasi yok: yeni gizli anahtarlar uretilecek (iki adimli dogrulama yeniden kurulmali).' }
  }
}
$newEnv = -not (Test-Path 'backend/.env')
if ($newEnv) {
  Copy-Item 'backend/.env.example' 'backend/.env'
  Set-EnvValue 'backend/.env' 'NODE_ENV' 'production'
  Set-EnvValue 'backend/.env' 'DB_SYNCHRONIZE' 'true'
  Set-EnvValue 'backend/.env' 'JWT_ACCESS_SECRET' (New-Secret)
  Set-EnvValue 'backend/.env' 'JWT_REFRESH_SECRET' (New-Secret)
  # Sistem sahibi parolasi: herkesin bildigi ornek parola yerine rastgele (kurulum sonunda gosterilir).
  Set-EnvValue 'backend/.env' 'SEED_OWNER_PASSWORD' ((New-Secret).Substring(0, 16))
  Ok 'backend/.env uretildi (guclu JWT secretlari atandi).'
} else {
  Ok 'backend/.env zaten var - korunuyor.'
}

# 4) Kok .env
$dbPass = Get-EnvValue 'backend/.env' 'DB_PASSWORD'; if (-not $dbPass) { $dbPass = 'stocktrack' }
$dbUser = Get-EnvValue 'backend/.env' 'DB_USERNAME'; if (-not $dbUser) { $dbUser = 'stocktrack' }
$dbName = Get-EnvValue 'backend/.env' 'DB_NAME';     if (-not $dbName) { $dbName = 'stocktrack' }
# Redis parolasi: varsa korunur (degisirse Redis ile API arasindaki bag kopar), yoksa uretilir.
if (-not (Test-Path '.env')) { Write-Utf8NoBom '.env' @('# Docker Compose interpolation (Postgres, Redis) - backend/.env ile ESLESMELI.') }
$redisPass = Get-EnvValue '.env' 'REDIS_PASSWORD'
if (-not $redisPass) { $redisPass = New-Secret }
# Yalniz bu dort satir yazilir: elle eklenen ayarlar (DOMAIN, VITE_API_URL, REDIS_MAXMEMORY ...) korunur.
Set-EnvValue '.env' 'DB_USERNAME' $dbUser
Set-EnvValue '.env' 'DB_PASSWORD' $dbPass
Set-EnvValue '.env' 'DB_NAME' $dbName
Set-EnvValue '.env' 'REDIS_PASSWORD' $redisPass
Ok 'Kok .env yazildi.'

# 4b) --reset (.env dosyalari hazir olmali: compose onlarsiz calismaz)
if ($Reset) {
  Warn '--reset: mevcut veritabani (volume) ve container''lar siliniyor...'
  # Yalniz veritabani birimi silinir. 'down -v' KULLANILMAZ: yedek birimini (api_backups) ve icindeki yedek
  # sifreleme anahtarini da silerdi; veri bir daha geri getirilemezdi.
  $proj = ((Split-Path -Leaf (Get-Location).Path).ToLowerInvariant() -replace '[^a-z0-9_-]', '')
  $vol = ''
  $cid = docker ps -aq --filter 'name=^/?stocktrack-postgres$' | Select-Object -First 1
  if ($cid) { $vol = docker inspect $cid --format '{{range .Mounts}}{{if eq .Destination `/var/lib/postgresql/data`}}{{.Name}}{{end}}{{end}}' | Select-Object -First 1 }
  if (-not $vol) { $vol = docker volume ls -q --filter "label=com.docker.compose.project=$proj" --filter 'label=com.docker.compose.volume=pgdata' | Select-Object -First 1 }
  docker @prod down --remove-orphans
  if ($LASTEXITCODE -ne 0) { Fail 'Servisler durdurulamadi; hicbir sey silinmedi.'; Wait-Enter 'Cikmak icin Enter'; exit 1 }
  if (-not $vol) { Warn 'Silinecek veritabani birimi bulunamadi (ilk kurulum olabilir); devam ediliyor.' }
  else {
    docker volume rm $vol | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "Veritabani birimi silinemedi: $vol"; Wait-Enter 'Cikmak icin Enter'; exit 1 }
    Ok "Veritabani silindi ($vol). Yedek klasoru korundu."
  }
}

# 5) Derle + baslat
Say 'Imajlar derleniyor ve servisler baslatiliyor (ilk sefer birkac dakika surebilir)...'
# Imajlar sirayla derlenir: iki imaj ayni anda internetten paket indirince kararsiz
# aglarda zaman asimi olusuyordu. Basarisiz olursa 3 kez denenir; indirilenler
# derleme onbelleginde kalir, her deneme kaldigi yerden devam eder.
$env:COMPOSE_PARALLEL_LIMIT = '1'
$built = $false
for ($try = 1; $try -le 3; $try++) {
  docker @prod build
  if ($LASTEXITCODE -eq 0) { $built = $true; break }
  if ($try -lt 3) {
    Warn "Derleme basarisiz oldu (deneme $try/3). 15 saniye sonra yeniden denenecek..."
    Start-Sleep -Seconds 15
  }
}
if (-not $built) {
  Fail 'Imajlar derlenemedi.'
  Show-BuildHelp
  Wait-Enter 'Cikmak icin Enter'; exit 1
}
# Eski kurulumda yedek klasoru kalici birime bagli degilse yedekler ve anahtar eski konteynerin icindedir; konteyner
# yenilenince silinirdi. Once disari alinir, API acilmadan kalici birime konur.
$apiId = docker ps -aq --filter 'name=^/?stocktrack-api$' | Select-Object -First 1
if ($apiId) {
  $mounts = "$(docker inspect $apiId --format '{{range .Mounts}}{{.Destination}} {{end}}')"
  if (-not (" $mounts " -like '* /app/backups *')) {
    $old = 'yedek-kurtarma-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    docker cp "${apiId}:/app/backups" "./$old"
    if ($LASTEXITCODE -eq 0) {
      docker @prod up --no-start
      docker cp "./$old/." 'stocktrack-api:/app/backups'
      if ($LASTEXITCODE -ne 0) { Fail "Eski yedekler ve anahtar kalici klasore konamadi. Kopyalari duruyor: $old"; Wait-Enter 'Cikmak icin Enter'; exit 1 }
      Ok "Eski yedekler ve sifre cozme anahtari kalici klasore tasindi (kopyasi: $old)."
    } else { Warn 'Eski konteynerde tasinacak yedek bulunamadi.' }
  }
}
docker @prod up -d
if ($LASTEXITCODE -ne 0) { Fail 'docker compose basarisiz oldu.'; Wait-Enter 'Cikmak icin Enter'; exit 1 }
Ok 'Container''lar baslatildi.'

# 6) API hazir olana kadar bekle
Say "API'nin hazir olmasi bekleniyor..."
$ready = $false
# Guncellemede once tam yedek alinir, sonra sema yenilenir; buyuk veritabaninda dakikalar surer (en cok 10 dk).
$until = (Get-Date).AddMinutes(10); $told = $false; $start = Get-Date
while ((Get-Date) -lt $until) {
  if (-not $told -and ((Get-Date) - $start).TotalSeconds -gt 90) { $told = $true; Say 'Suruyor: guncellemede once yedek alinir, buyuk veritabaninda birkac dakika surebilir...' }
  try {
    $r = Invoke-WebRequest -Uri 'http://localhost:3000/api/v1/health' -UseBasicParsing -TimeoutSec 3
    if ($r.StatusCode -eq 200) { $ready = $true; break }
  } catch { Start-Sleep -Seconds 2 }
}

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Sort-Object InterfaceMetric | Select-Object -First 1).IPAddress
if (-not $ip) { $ip = 'localhost' }
$oEmail = Get-EnvValue 'backend/.env' 'SEED_OWNER_EMAIL';    if (-not $oEmail) { $oEmail = 'owner@stocktrack.local' }
$oPass  = Get-EnvValue 'backend/.env' 'SEED_OWNER_PASSWORD'; if (-not $oPass)  { $oPass  = 'Owner123!' }

if (-not $ready) {
  Fail 'API beklenen surede yanit vermedi. Son API kayitlari:'
  $logs = (docker @prod logs --tail 40 api | Out-String)
  Write-Host $logs
  if ($logs -match 'password authentication failed') {
    Write-Host 'Veritabani parolasi, daha onceki bir kurulumdan kalan veritabaniyla uyusmuyor. Verileriniz duruyor.' -ForegroundColor Yellow
    Write-Host '  - Veriler gerekliyse: eski kurulumun backend/.env dosyasindaki DB_PASSWORD degerini yazip yeniden calistirin.' -ForegroundColor Yellow
    Write-Host '  - Gerekli degilse:    install.bat --reset   (veritabanindaki HER SEY silinir)' -ForegroundColor Yellow
  } else {
    Write-Host 'Verileriniz duruyor. API hala aciliyor olabilir; birkac dakika sonra bakin:' -ForegroundColor Yellow
    Write-Host '  docker compose -f docker-compose.prod.yml logs --tail 40 api' -ForegroundColor Yellow
    Write-Host 'Acilmiyorsa yukaridaki ilk hata satirini iletin.' -ForegroundColor Yellow
  }
  Wait-Enter 'Cikmak icin Enter'; exit 1
}
Ok 'API hazir.'

# Ayarlarin kopyasi yedek birimine, yedek anahtarinin kopyasi bu klasore: biri silinse oteki kalir.
docker cp 'backend/.env' 'stocktrack-api:/app/backups/kurulum-ayarlari.env'
if ($LASTEXITCODE -ne 0) { Warn 'Ayar dosyasinin kopyasi alinamadi.' }
docker cp 'stocktrack-api:/app/backups/backup-key.priv.pem' 'yedek-anahtari.pem.yeni'
if ($LASTEXITCODE -eq 0 -and (Test-Path 'yedek-anahtari.pem.yeni')) {
  # Eski anahtar baska yedekleri acabilir: farkliysa uzerine yazilmaz, yaninda saklanir.
  if ((Test-Path 'yedek-anahtari.pem') -and ((Get-FileHash 'yedek-anahtari.pem').Hash -ne (Get-FileHash 'yedek-anahtari.pem.yeni').Hash)) {
    Move-Item 'yedek-anahtari.pem' ('yedek-anahtari-eski-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.pem')
  }
  Move-Item -Force 'yedek-anahtari.pem.yeni' 'yedek-anahtari.pem'
  Ok 'Yedek anahtarinin kopyasi: yedek-anahtari.pem (bu bilgisayar disinda da saklayin).'
} else { Warn 'Yedek anahtarinin kopyasi alinamadi; Ayarlar > Veritabani yedekleme ekranindan indirin.' }

# 7b) Ilk hesap/varsayilanlari kesinlestir (idempotent + gorunur)
Say 'Ilk kullanici ve varsayilanlar kontrol ediliyor...'
docker @prod run --rm api node dist/database/seed.js
if ($LASTEXITCODE -ne 0) { Warn 'Tohumlama adimi uyari verdi - yukaridaki kayitlara bakin.' }

Write-Host ''
Write-Host '============================================================' -ForegroundColor Green
Write-Host ' Kurulum tamamlandi!' -ForegroundColor Green
Write-Host " Arayuz : http://$ip/            (bu bilgisayar: http://localhost/)"
Write-Host " API    : http://$ip`:3000/api"
if ($Sessiz) { Write-Host " Giris  : $oEmail  (parola: backend/.env, SEED_OWNER_PASSWORD)" }
elseif ($newEnv) { Write-Host " Giris  : $oEmail  /  $oPass" }
else { Write-Host " Giris  : $oEmail  /  $oPass   (ilk kurulum parolasi; degistirdiyseniz kendi parolaniz)" }
Write-Host '------------------------------------------------------------' -ForegroundColor Green
Write-Host ' Durdur : docker compose -f docker-compose.prod.yml down'
Write-Host ' Sifirla: install.bat --reset   (veritabanini siler, yedekler kalir)'
Write-Host '============================================================' -ForegroundColor Green
Wait-Enter 'Kapatmak icin Enter'
