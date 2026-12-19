FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY backend/requirements-hosted.txt ./
RUN pip install --no-cache-dir -r requirements-hosted.txt
COPY backend/__init__.py backend/hosted.py backend/telemetry.py ./backend/
COPY backend/api/__init__.py backend/api/health.py backend/api/tools.py ./backend/api/
COPY frontend/modules/tools/manifests ./frontend/modules/tools/manifests
USER 10001:10001
CMD ["python", "-m", "uvicorn", "backend.hosted:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--no-proxy-headers"]
