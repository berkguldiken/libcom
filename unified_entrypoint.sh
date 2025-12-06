#!/bin/bash

# Default to port 80 if PORT is not set
export PORT="${PORT:-80}"

echo "🚀 Starting Unified Container on port $PORT..."

# Replace ${PORT} in nginx.template.conf and save to /etc/nginx/nginx.conf
envsubst '${PORT}' < /app/unified_config/nginx.template.conf > /etc/nginx/nginx.conf

# Database handling
echo "📦 Database Configuration..."
# If DATABASE_URL is set, use it. If not, Django defaults to sqlite3.
# WARNING: sqlite3 database in container will be lost on restart unless volume is mounted.

# Run migrations
cd /app/backend
echo "Running migrations..."
python manage.py migrate --noinput

# Initialize sources if needed
echo "🔧 Initializing default sources..."
python manage.py init_sources

# Collect static files again just in case
python manage.py collectstatic --noinput

cd /app

# Start supervisord
echo "🔥 Starting processes with Supervisor..."
exec supervisord -c /app/unified_config/supervisord.conf
