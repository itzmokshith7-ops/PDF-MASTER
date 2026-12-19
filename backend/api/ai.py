"""Loopback-only AI jobs. One in-memory job store per Uvicorn process."""
import asyncio
import json
from dataclasses import dataclass, field
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import StreamingResponse

from backend.engines.ai import workspace
from backend.engines.ai.models import Run
from backend.engines.ai.ollama import CHAT, EMBED, ModelError, Ollama

router = APIRouter(prefix="/ai", tags=["Local AI"])


@dataclass
class Job:
    state: str = "running"
    fraction: float = 0
    message: str = "Starting local AI"
    result: dict | None = None
    task: asyncio.Task | None = None
    change: asyncio.Event = field(default_factory=asyncio.Event)

    def update(self, fraction, message):
        self.fraction, self.message = fraction, message
        self.change.set()
        self.change = asyncio.Event()

    def snapshot(self):
        return dict(state=self.state, progress=self.fraction, message=self.message, result=self.result)


jobs: dict[UUID, Job] = {}


async def execute(key, job, request):
    try:
        async with asyncio.timeout(450):
            job.result = await workspace.run(request, job.update)
        job.state = "done"
        job.update(1, "Finished")
    except asyncio.CancelledError:
        job.state = "canceled"
        job.update(0, "Canceled")
        raise
    except (ModelError, TimeoutError) as error:
        job.state = "error"
        job.update(0, str(error) or "The local job timed out. Choose fewer pages.")
    except Exception:
        job.state = "error"
        job.update(0, "Local processing failed. Check Ollama and retry.")
    finally:
        asyncio.get_running_loop().call_later(120, jobs.pop, key, None)


def find(key):
    if key not in jobs:
        raise HTTPException(404, "This local job has expired or was cleared.")
    return jobs[key]


@router.get("/status")
async def status():
    async with Ollama.client() as client:
        try:
            return await Ollama(client).status()
        except ModelError:
            return {"online": False, "models": {CHAT: False, EMBED: False}}


@router.post("/jobs", status_code=202)
async def start(request: Run):
    if sum(j.state == "running" for j in jobs.values()) >= 2:
        raise HTTPException(429, "Two local AI jobs are running. Retry when one finishes.")
    # Cap completed results even when a client abandons its downloads.
    if len(jobs) >= 32:
        oldest = next((k for k, j in jobs.items() if j.state != "running"), None)
        if oldest is not None:
            jobs.pop(oldest)
    key, job = uuid4(), Job()
    jobs[key] = job
    job.task = asyncio.create_task(execute(key, job, request))
    return {"id": key}


@router.get("/jobs/{key}")
async def get_job(key: UUID):
    return find(key).snapshot()


@router.get("/jobs/{key}/events")
async def events(key: UUID):
    job = find(key)
    async def stream():
        while True:
            changed = job.change
            yield "data: " + json.dumps(job.snapshot(), ensure_ascii=True) + "\n\n"
            if job.state != "running":
                # A change during the yield still needs its final event.
                if job.change is not changed:
                    yield "data: " + json.dumps(job.snapshot()) + "\n\n"
                break
            try:
                await asyncio.wait_for(changed.wait(), 12)
            except TimeoutError:
                yield ": heartbeat\n\n"
    return StreamingResponse(stream(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"})


@router.delete("/jobs/{key}", status_code=204)
async def clear(key: UUID):
    job = jobs.pop(key, None)
    if job and job.task and not job.task.done():
        job.task.cancel()
        job.state = "canceled"
        job.update(0, "Canceled")
    return Response(status_code=204)
