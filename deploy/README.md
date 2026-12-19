# M12 deployment runbook

## Select a profile

| Profile | Entry point | Tools | Processing boundary |
| --- | --- | --- | --- |
| Windows on one PC | `backend.local:app` on 127.0.0.1:5173 | 40 | The browser handles PDFs. The five AI tools send selected text and prompts to local FastAPI and Ollama. |
| Browser-only self-hosting | Nginx and `backend.hosted:app` with Compose | 35 | The server only serves the app, health endpoint, tool descriptions and OpenAPI schema. AI routes are omitted. |

Keep the Windows profile on loopback. It uses an in-memory job store and one process. Its intended audience is one local user. Use the root README for the no-Docker setup.

## Test the HTTPS deployment locally

Docker Desktop with Linux containers and Docker Compose v2 is required for this optional test. Start in the project root after running the Windows install. Use the virtual environment created in the README.

```powershell
.\.venv\Scripts\python.exe -m pip install -r .\tests\requirements.txt
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe .\deploy\test_certificate.py
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 120
docker compose ps
.\.venv\Scripts\python.exe .\deploy\smoke.py --test-cert
docker compose down
```

The helper creates a seven-day self-signed certificate for localhost and 127.0.0.1. It refuses to overwrite existing keys. The smoke script checks the TLS certificate against the generated PEM first, then allows the self-signed certificate in its isolated test browser. It checks the catalog, blocked writes, isolation headers, an OCR workflow and downloaded text. For interactive HTTPS use a locally trusted certificate or your domain's certificate. No changes to the system trust store are required by the smoke script.

If Nginx reports a key permission error on a Linux host, grant read access to the web container group for this dedicated key copy. The container uses GID 101. Keep the directory traversable for that group and check that the source is a directory containing both expected files. Docker Desktop maps bind-mount permissions differently from a Linux host.

```bash
sudo chgrp 101 deploy/tls/privkey.pem
sudo chmod 640 deploy/tls/privkey.pem
```

## Operator-managed HTTPS

Use a dedicated host with DNS and a trusted certificate for your domain. Configure your certificate manager to put the PEM chain and matching private key in a dedicated directory outside the project. The files must be named `fullchain.pem` and `privkey.pem`. Copy the files or mount complete resolved paths so symlinks never point outside the mounted directory. The TLS folder is mounted read-only. The image excludes local secrets. The web service binds only to 127.0.0.1:8443 by default. To serve an approved public domain directly on a Linux server, set the following variables in the server shell and replace the example paths and hostname.

```bash
export PDF_TLS_DIR=/srv/pdf-master/tls
export PDF_BIND=0.0.0.0
export PDF_PORT=443
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 120
curl --fail https://pdf.example.org/api/v1/health
python deploy/smoke.py --url https://pdf.example.org
```

Use the normal certificate chain check for the domain. Only TLS traffic should reach the web service. The API is on an internal network. The configuration allows GET and HEAD at Nginx and caps API traffic per IP. It isolates cross-origin workers for PDF.js and Office and permits dynamic evaluation only in the Office worker directory. Each container has a read-only root, bounded memory/CPU, no extra capabilities and a small temporary filesystem. The static build flag and the separate server entry point both restrict the tool catalog. Check `docker compose logs --tail 100 web api` for startup failures. The services disable routine request logs. FastAPI emits aggregate JSON counters tagged api_window on the first completed API request after each minute and on server errors. Counts cover response classes and mean duration. The counters omit request paths, IDs, addresses, bodies and headers. No external tracking service is configured.

After replacing certificate files, validate and reload with `docker compose exec web nginx -t` and `docker compose exec web nginx -s reload`. Test the external URL after renewal. Keep the previous tested source archive and corresponding image IDs or tagged images. To roll back, restore that version and its configuration, then recreate both services with `docker compose up -d --build --force-recreate --wait`. The default base image tags can change over time. Record deployed image digests for exact image rollback. Rerun the smoke check after every change.

## Backup and recovery

Open Settings in the original browser profile before changing origins. Export the JSON and store it privately. Restore it at the new origin using Settings. Preview the counts before confirming. Existing workflow names take priority and favorites are merged. To replace a conflicting template, rename it or export a separate copy and delete the old entry deliberately. Templates contain operation settings and may include personal watermark text. The backup is plain JSON. Keep your PDFs, generated downloads, domain keys and deployment configuration separately. Each user owns their own browser data. There is no persistent server file database in this release. User AI jobs expire and are excluded from backups.

Run a restore drill in a fresh browser profile. Confirm that a saved template produces the expected PDF and that repeating the restore does not duplicate it. To recover after a server loss, redeploy the archived source and certificates, restore DNS if needed and run the smoke check. Existing browser data remains scoped to its original scheme, host and port.

## Verification and operating costs

The GitHub Actions workflow runs tests, builds the two images and starts the stack with a disposable certificate. It packages tracked source only after the checks pass. Production deployment remains operator-controlled. No publishing credentials are needed for CI.

The local profile consumes your PC's electricity, memory and storage. Hosting cost can be estimated as monthly server rental + backup and domain costs + billable outbound GB × your provider's per-GB price. The Office engine alone is roughly 237 MiB before transfer compression. One hundred cold loads at that size would transfer about 23 GiB. Track actual compressed transfer sizes at the host. Optional donations could offset hosting while keeping the tools free. This release includes no payment collection or per-day quotas.
