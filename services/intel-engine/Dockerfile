FROM python:3.13-slim

WORKDIR /app

# Install system dependencies for Postgres and curl for diagnostics
RUN apt-get update && apt-get install -y libpq-dev gcc curl && rm -rf /var/lib/apt/lists/*

# Build context = monorepo root (set in compose.yml and Railway root directory)
COPY services/intel-engine/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY services/intel-engine/ .

EXPOSE 3003

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-3003}"]
