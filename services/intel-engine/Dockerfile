# Build stage: installs the pinned requirements into /opt/venv. Every dependency
# ships a wheel for python:3.13-slim (psycopg uses the bundled libpq), so no
# compiler or libpq-dev is needed here, and none reaches the runtime image.
FROM python:3.13-slim AS builder

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Build context = monorepo root (set in compose.yml and Railway root directory)
COPY services/intel-engine/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Runtime stage: the venv and the app only.
FROM python:3.13-slim

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY services/intel-engine/ .

EXPOSE 3003

CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-3003}"]
