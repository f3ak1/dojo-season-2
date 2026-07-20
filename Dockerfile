# ==========================================
# Stage 1: Build the React frontend
# ==========================================
FROM node:20-alpine AS frontend-builder
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

# ==========================================
# Stage 2: Build the FastAPI backend and integrate
# ==========================================
FROM python:3.12-slim AS runner

# Install dependencies needed at runtime (including sqlite3 for verification/cli)
RUN apt-get update && apt-get install -y --no-install-recommends \
    sqlite3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python requirements
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend source code
COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini ./

# Copy built frontend static files from Stage 1 into the location expected by main.py
COPY --from=frontend-builder /app/dist ./static

# Ensure the database directory exists
RUN mkdir -p /app/data && chmod 755 /app/data
COPY backend/app.db /app/data/navigator.db

# Environment configuration
ENV PORT=8080
ENV PYTHONUNBUFFERED=1
# Set default DATABASE_URL pointing to the data folder
ENV DATABASE_URL=sqlite:////app/data/navigator.db

# Expose port (mostly metadata)
EXPOSE 8080

# Run uvicorn on start
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
