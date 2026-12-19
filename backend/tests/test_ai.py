import asyncio
import json
import unittest
from unittest.mock import patch

import httpx
from backend.main import app
from backend.api import ai
from backend.engines.ai.models import CitedText, Page, Run
from backend.engines.ai.ollama import ModelError
from backend.engines.ai.retrieval import passages, retrieve
from backend.engines.ai.workspace import checked, process


class AiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1")
        self.addAsyncCleanup(self.client.aclose)
        self.payload = {"mode":"chat","question":"When?","pages":[{"page":2,"text":"The lab opens at nine."}]}

    async def test_bounds_and_origin_before_job(self):
        route = "/api/v1/ai/jobs"
        for headers, code in [({"origin":"https://example.org"},403),({"host":"example.org"},403)]:
            self.assertEqual((await self.client.post(route,json=self.payload,headers=headers)).status_code,code)
        self.assertEqual((await self.client.post(route,content=b"a"*140000,headers={"content-type":"application/json"})).status_code,413)
        self.assertEqual((await self.client.post(route,content="text")).status_code,415)
        self.assertEqual((await self.client.post(route,json={**self.payload,"pages":self.payload["pages"]*2})).status_code,422)

    async def test_sse_completion_and_clear(self):
        async def run(job, report):
            report(.5,"Working")
            return {"items":[],"note":"No support"}
        with patch.object(ai.workspace,"run",run):
            r = await self.client.post("/api/v1/ai/jobs",json=self.payload)
            self.assertEqual(r.status_code,202)
            url="/api/v1/ai/jobs/"+r.json()["id"]
            events=await self.client.get(url+"/events")
            self.assertIn("text/event-stream",events.headers["content-type"])
            self.assertIn("no-store",events.headers["cache-control"])
            snapshots=[json.loads(line[6:]) for line in events.text.splitlines() if line.startswith("data: ")]
            self.assertEqual(snapshots[-1]["state"],"done")
            self.assertEqual((await self.client.get(url)).json()["result"]["note"],"No support")
            await self.client.delete(url)
            self.assertEqual((await self.client.get(url)).status_code,404)

    async def test_compute_limit_cancel_and_retry(self):
        gate=asyncio.Event()
        async def run(job, report):
            await gate.wait()
        with patch.object(ai.workspace,"run",run):
            route="/api/v1/ai/jobs"
            async def start(): return await self.client.post(route,json=self.payload)
            first,second=await start(),await start()
            self.assertEqual((await start()).status_code,429)
            for response in [first,second]:
                self.assertEqual((await self.client.delete(route+"/"+response.json()["id"])).status_code,204)
            third=await start()
            self.assertEqual(third.status_code,202)
            await self.client.delete(route+"/"+third.json()["id"])
            await asyncio.sleep(0)

    async def test_qdrant_ranks_and_isolates(self):
        class Vectors:
            async def vectors(self, texts):
                return [[1.,0.] if "lab" in t else [0.,1.] for t in texts]
        for n in [2,8]:
            chunks=passages([Page(page=1,text="History of the library"),Page(page=n,text="lab schedule")])
            hits=await retrieve(Vectors(),chunks,"lab")
            self.assertEqual([p.page for p in hits],[n,1])

    def test_utf16_anchor_and_chunk_boundaries(self):
        source="😀 "+("desk "*130)+"goggles"
        chunks=passages([Page(page=2,text=source)])
        item={"items":[{"source":chunks[-1].id,"text":"Wear goggles","quote":"goggles"}]}
        row=checked(json.dumps(item),CitedText,chunks,"chat",{2:source})[0]
        self.assertEqual(row["citation"]["start"],source.index("goggles")+1)
        item["items"][0]["quote"]="invented"
        with self.assertRaises(ValueError):
            checked(json.dumps(item),CitedText,chunks,"chat",{2:source})

    async def test_uncited_model_output_rejected(self):
        class Invalid:
            calls=0
            async def generate(self,*args):
                self.calls+=1
                return '{"items":[{"source":5,"text":"claim","quote":"made up"}]}'
        fake=Invalid()
        with self.assertRaises(ModelError):
            await process(Run.model_validate({**self.payload,"mode":"summary"}),lambda *_:None,fake)
        self.assertEqual(fake.calls,2)
