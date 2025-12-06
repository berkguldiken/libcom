# Docker Hub Push Guide

This guide explains how to push your Docker images to Docker Hub as private repositories.

## Prerequisites
- Docker Hub account (sign up at https://hub.docker.com)
- Docker installed and running locally

## Quick Start

### Option 1: Using the Script (Recommended)

1. **Edit the script** (`push-to-dockerhub.ps1` for Windows or `push-to-dockerhub.sh` for Linux/Mac):
   ```powershell
   # Change this line:
   $DOCKERHUB_USERNAME = "your-dockerhub-username"
   # To your actual Docker Hub username
   ```

2. **Run the script**:
   - **Windows (PowerShell)**:
     ```powershell
     .\push-to-dockerhub.ps1
     ```
   - **Linux/Mac**:
     ```bash
     chmod +x push-to-dockerhub.sh
     ./push-to-dockerhub.sh
     ```

3. **Make repositories private**:
   - Go to https://hub.docker.com/repositories
   - Click on each repository (`libcom-backend` and `libcom-frontend`)
   - Go to **Settings** → **Make Private**

### Option 2: Manual Steps

1. **Login to Docker Hub**:
   ```bash
   docker login
   ```

2. **Build images**:
   ```bash
   docker build -t your-username/libcom-backend:latest ./backend
   docker build -t your-username/libcom-frontend:latest ./frontend
   ```

3. **Push images**:
   ```bash
   docker push your-username/libcom-backend:latest
   docker push your-username/libcom-frontend:latest
   ```

4. **Make private** (see step 3 above)

## Using Images on Your Server

Once pushed, update your `docker-compose.yml` on the server:

```yaml
services:
  backend:
    image: your-username/libcom-backend:latest
    # Remove the 'build' section
    
  frontend:
    image: your-username/libcom-frontend:latest
    # Remove the 'build' section
```

Then on your server:
```bash
docker login  # Login with your Docker Hub credentials
docker-compose pull  # Pull the latest images
docker-compose up -d  # Start the containers
```

## Important Notes

- **Free tier**: Docker Hub free tier allows 1 private repository. You'll need a paid plan ($5/month) for multiple private repos.
- **Alternative**: Consider using GitHub Container Registry (ghcr.io) which offers unlimited private images for free.
- **Security**: Never commit Docker Hub credentials to your repository.
