FROM node:24-bookworm-slim AS build
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV VITE_BROWSER_ONLY=true
RUN npm run build

FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements-hosted.txt ./
RUN pip install --no-cache-dir -r requirements-hosted.txt
COPY backend/__init__.py backend/hosted.py backend/telemetry.py ./backend/
COPY backend/api/__init__.py backend/api/health.py backend/api/tools.py ./backend/api/
COPY frontend/modules/tools/manifests ./frontend/modules/tools/manifests
RUN apt-get update && apt-get install -y --no-install-recommends nginx
COPY deploy/nginx.conf /etc/nginx/nginx.conf
# Render terminates HTTPS at its edge. Keep the catalog on loopback.
RUN sed -i -e 's/listen 8443 ssl;/listen 10000;/' -e '/http2 on;/d' -e '/^ *ssl_/d' -e 's|http://api:8000|http://127.0.0.1:8000|' /etc/nginx/nginx.conf
COPY --from=build /src/dist/ /usr/share/nginx/html/
USER 10001:10001
RUN nginx -t
EXPOSE 10000
CMD ["sh","-c","python -m uvicorn backend.hosted:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers & exec nginx -g 'daemon off;'"]
