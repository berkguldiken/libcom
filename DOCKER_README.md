# Libcom - Manga Library & Reader

## Quick Start with Docker

### Prerequisites
- Docker Desktop installed
- Docker Compose installed

### Start the Application

```bash
# Clone the repository
git clone <your-repo-url>
cd Libcom

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop all services
docker-compose down
```

### Access the Application

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000/api
- **Django Admin**: http://localhost:8000/admin
  - Username: `admin`
  - Password: `admin`

### Lockdown Mode
To enable password protection, add this to your `backend/.env` file:
```
LOCKDOWN_PASSWORD=your_secret_password
```

### Default Sources

The application automatically initializes with these manga sources:

| Source | Status | Type |
|--------|--------|------|
| AsuraScans | ✅ Active | HTML scraping |
| FlameComics | ✅ Active | HTML scraping |
| ManhuaUS | ✅ Active | Madara (WordPress) |
| Thunder Scans | ✅ Active | MangaThemesia |
| Vortex Scans | ✅ Active | API-based |
| AquaManga | ❌ Disabled | Cloudflare blocked |
| MangaDex | ✅ Active | API-based |

### Fresh Start

To completely reset the database:

```bash
# Stop and remove containers
docker-compose down -v

# Start fresh
docker-compose up -d
```

All sources will be automatically re-initialized!

## Development

### Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate  # Windows
source venv/bin/activate  # Linux/Mac
pip install -r requirements.txt
python manage.py runserver
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

## Environment Variables

Create `.env` files for production:

### backend/.env
```
DEBUG=0
SECRET_KEY=your-production-secret-key
DATABASE_URL=postgresql://user:pass@db:5432/libcom
ALLOWED_HOSTS=yourdomain.com,www.yourdomain.com
```

### frontend/.env.local
```
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
```

## Docker Commands

```bash
# Build images
docker-compose build

# Start in background
docker-compose up -d

# View logs
docker-compose logs -f backend
docker-compose logs -f frontend

# Run Django commands
docker-compose exec backend python manage.py migrate
docker-compose exec backend python manage.py createsuperuser
docker-compose exec backend python manage.py init_sources

# Shell access
docker-compose exec backend bash
docker-compose exec frontend sh

# Stop services
docker-compose stop

# Remove everything
docker-compose down -v
```

## Features

- 📚 Multi-source manga library
- 🔍 Cross-source search
- 📖 Built-in manga reader
- 📊 Reading history
- 🔖 Library management
- 🎨 Modern, responsive UI
- 🐳 Docker-ready deployment

## Tech Stack

- **Backend**: Django 5, Django Ninja
- **Frontend**: Next.js 14, React, TypeScript
- **Database**: PostgreSQL
- **Cache**: Redis (optional)
- **Scrapers**: FlameComics (API), AsuraScans, AquaManga

## License

MIT
