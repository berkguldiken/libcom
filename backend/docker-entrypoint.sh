#!/bin/bash
set -e

echo "🚀 Starting Libcom Backend..."

# Initialize PORT variable (default to 8000)
PORT=${PORT:-8000}

# Optional: Wait for database (skip if DB_HOST is not set or if using Cloud SQL Proxy)
if [ -n "$DB_HOST" ]; then
    echo "⏳ Waiting for database at $DB_HOST..."
    # Only try to wait if nc is installed and we have a host
    if command -v nc &> /dev/null; then
        while ! nc -z $DB_HOST ${DB_PORT:-5432}; do
            sleep 0.1
        done
        echo "✅ Database is ready!"
    fi
fi

# Run migrations (Safe to run on restart for small apps, but ideally separate job)
echo "📦 Running database migrations..."
# Use || true so container starts even if DB config is missing (common on first deploy)
python manage.py migrate --noinput || echo "⚠️ Migration failed (Database config missing?) - Continuing to start server..."

# Initialize default sources
echo "🔧 Initializing default sources..."
python manage.py init_sources || echo "⚠️ Init sources failed - Continuing..."

# Collect static files
echo "📁 Collecting static files..."
python manage.py collectstatic --noinput || true

# Start server
echo "🌐 Starting Django server on port $PORT..."
# Cloud Run optimization:
# - 2 workers max (Cloud Run free tier has limited memory)
# - max-requests: restart workers after N requests to prevent memory leaks
# - max-requests-jitter: random jitter to prevent all workers restarting at once
# - timeout: kill slow requests
exec gunicorn config.wsgi:application \
    --bind 0.0.0.0:$PORT \
    --workers 2 \
    --threads 4 \
    --max-requests 500 \
    --max-requests-jitter 50 \
    --timeout 120
