FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates gnupg \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./

RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt mysql-connector-python

COPY frontend/package*.json ./frontend/

RUN cd /app/frontend && npm ci

COPY backend ./backend
COPY frontend ./frontend

RUN cd /app/frontend && npm run build

EXPOSE 8000 4173

CMD ["sh", "-c", "cd /app/backend && uvicorn app:app --host 0.0.0.0 --port 8000 & cd /app/frontend && npm run preview -- --host 0.0.0.0 --port 4173"]
