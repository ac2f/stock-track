#!/bin/sh
# Konteyner girişi: root olarak başlar, yedek ve dosya klasörlerini "node" kullanıcısına yazılabilir yapar,
# sonra yetkiyi düşürüp uygulamayı çalıştırır. (Uygulama hiçbir zaman root olarak çalışmaz.)
set -e

if [ "$(id -u)" = "0" ]; then
  # Yedek klasörü ile görsel ve ek klasörü.
  for DIR in "${BACKUP_DIR:-backups}" "${FILES_DIR:-files}"; do
    mkdir -p "$DIR"
    # Eski sürümler birimi root olarak oluşturmuş olabilir; yalnız sahibi farklıysa düzelt
    # (büyük klasörde her açılışta özyinelemeli chown yapmamak için).
    if [ "$(stat -c %U "$DIR" 2>/dev/null)" != "node" ]; then
      chown -R node:node "$DIR"
    fi
  done
  exec su-exec node:node "$@"
fi

exec "$@"
