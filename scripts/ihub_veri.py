"""ihub için veritabanı yedeği ve geri yükleme. Yalnızca Python'un kendi kitaplığı.

    python scripts/ihub_veri.py yedek <dosya>
    python scripts/ihub_veri.py geri-yukle <dosya> --onayli

Geri yükleme şu anki veritabanını silmez; stocktrack_onceki_<tarih> adıyla saklar.
Volume silen hiçbir komut (down -v) kullanılmaz.
"""
import argparse
import datetime
import os
import re
import shutil
import subprocess
import sys

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KAP = "stocktrack-postgres"
BILESIM = ["compose", "-f", os.path.join(KOK, "docker-compose.prod.yml")]

# Çıktı dosyaya yönlendirilince Windows'un kod sayfası Türkçe harfte hata vermesin.
for akis in (sys.stdout, sys.stderr):
    if hasattr(akis, "reconfigure"):
        akis.reconfigure(encoding="utf-8", errors="replace")


class Hata(Exception):
    pass


def env_oku(yol):
    d = {}
    try:
        with open(yol, encoding="utf-8-sig") as f:
            for s in f:
                if "=" in s and not s.lstrip().startswith("#"):
                    k, v = s.rstrip("\r\n").split("=", 1)
                    d[k.strip()] = v.strip()
    except OSError:
        pass
    return d


def docker(*arg, girdi=None, cikti=subprocess.PIPE):
    exe = shutil.which("docker")
    if not exe:
        raise Hata("Docker bulunamadı.")
    r = subprocess.run([exe, *arg], stdin=girdi or subprocess.DEVNULL, stdout=cikti, stderr=subprocess.PIPE)
    if r.returncode:
        raise Hata("docker %s başarısız: %s" % (arg[0], r.stderr.decode("utf-8", "replace").strip()[-400:]))
    return (r.stdout or b"").decode("utf-8", "replace").strip()


def kimlik():
    e = env_oku(os.path.join(KOK, ".env"))
    ad, kullanici = e.get("DB_NAME") or "stocktrack", e.get("DB_USERNAME") or "stocktrack"
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,40}", ad):
        raise Hata("Veritabanı adı desteklenmiyor.")
    return kullanici, ad


def sql(kullanici, komut):
    return docker("exec", KAP, "psql", "-U", kullanici, "-d", "postgres", "-qAtX", "-v", "ON_ERROR_STOP=1", "-c", komut)


def yedek(dosya):
    kullanici, ad = kimlik()
    gecici = dosya + ".yeni"
    try:
        with open(gecici, "wb") as f:
            docker("exec", KAP, "pg_dump", "-U", kullanici, "-Fc", "-d", ad, cikti=f)
        with open(gecici, "rb") as f:
            if f.read(5) != b"PGDMP":
                raise Hata("Yedek dosyası beklenen biçimde değil.")
        os.replace(gecici, dosya)
    finally:
        if os.path.exists(gecici):
            os.remove(gecici)
    print("Yedek alındı.")


def geri_yukle(dosya, onayli):
    if not onayli:
        raise Hata("Geri yükleme için --onayli gerekir.")
    if env_oku(os.path.join(KOK, "backend", ".env")).get("SYNC_ROLE", "").lower() == "replica":
        raise Hata("Bu bilgisayar yerel kopya (replika); veritabanı ana sunucudan eşitlenir, geri yüklenmez.")
    kullanici, ad = kimlik()
    yeni, onceki = ad + "_ihub_yeni", ad + "_onceki_" + datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    sql(kullanici, 'drop database if exists "%s"' % yeni)
    sql(kullanici, 'create database "%s"' % yeni)
    try:
        with open(dosya, "rb") as f:
            docker("exec", "-i", KAP, "pg_restore", "-U", kullanici, "-d", yeni, "--no-owner", "--exit-on-error", girdi=f)
    except (Hata, OSError):
        sql(kullanici, 'drop database if exists "%s"' % yeni)
        raise
    docker(*BILESIM, "stop", "api")
    try:
        sql(kullanici, 'alter database "%s" rename to "%s"' % (ad, onceki))
        try:
            sql(kullanici, 'alter database "%s" rename to "%s"' % (yeni, ad))
        except Hata:
            sql(kullanici, 'alter database "%s" rename to "%s"' % (onceki, ad))
            raise
    finally:
        docker(*BILESIM, "start", "api")
    print("Geri yüklendi. Eski veritabanı %s adıyla duruyor." % onceki)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("komut", choices=["yedek", "geri-yukle"])
    a.add_argument("dosya")
    a.add_argument("--onayli", action="store_true")
    g = a.parse_args()
    try:
        yedek(g.dosya) if g.komut == "yedek" else geri_yukle(g.dosya, g.onayli)
    except (Hata, OSError) as e:
        print("HATA: %s" % e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
