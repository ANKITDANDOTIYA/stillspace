set -eu
: "${DJANGO_SECRET_KEY:?Set a signing key}"
: "${POSTGRES_HOST:?Configure PostgreSQL}"
: "${POSTGRES_PASSWORD:?Configure PostgreSQL}"
python manage.py migrate --noinput
python manage.py seed
nginx
exec gunicorn config.wsgi:application --bind 127.0.0.1:8000 --workers 2 --preload
