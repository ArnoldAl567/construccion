#!/usr/bin/env sh
set -eu

PORT="${PORT:-10000}"

sed -ri "s/^Listen [0-9]+$/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf

if [ -z "${APP_KEY:-}" ]; then
    echo "APP_KEY no esta configurada. Genera una con: php artisan key:generate --show" >&2
    exit 1
fi

if [ -n "${APP_RUNTIME_CACHE_DIR:-}" ]; then
    install -d -o www-data -g www-data -m 0750 "$APP_RUNTIME_CACHE_DIR" "$APP_RUNTIME_CACHE_DIR/views"
    export APP_CONFIG_CACHE="$APP_RUNTIME_CACHE_DIR/config.php"
    export APP_PACKAGES_CACHE="$APP_RUNTIME_CACHE_DIR/packages.php"
    export APP_SERVICES_CACHE="$APP_RUNTIME_CACHE_DIR/services.php"
    export VIEW_COMPILED_PATH="$APP_RUNTIME_CACHE_DIR/views"
fi

if [ "${APP_RUN_MIGRATIONS:-true}" = "true" ]; then
    php artisan migrate --force
fi

php artisan config:cache
php artisan view:cache

exec apache2-foreground
