import json
import math
import httpx

CHAT = "qwen2.5:1.5b"
EMBED = "all-minilm:latest"


class ModelError(Exception):
    """A message safe to display without including document text."""


class Ollama:
    def __init__(self, client):
        self.client = client

    @staticmethod
    def client():
        return httpx.AsyncClient(base_url="http://127.0.0.1:11434", trust_env=False,
                                 follow_redirects=False, timeout=httpx.Timeout(150, connect=3))

    async def request(self, method, route, **kwargs):
        try:
            response = await self.client.request(method, route, **kwargs)
            if response.status_code == 404:
                raise ModelError("A local model is missing. Pull the models listed in AI setup and retry.")
            response.raise_for_status()
            return response.json()
        except httpx.ConnectError:
            raise ModelError("Start Ollama on this PC, then retry.") from None
        except (httpx.HTTPError, ValueError):
            raise ModelError("Local Ollama could not finish the request. Check its models and available memory.") from None

    async def status(self):
        data = await self.request("GET", "/api/tags")
        names = {model.get("name") for model in data.get("models", [])}
        return {"online": True, "models": {name: name in names for name in (CHAT, EMBED)}}

    async def vectors(self, texts):
        reply = await self.request("POST", "/api/embed", json={"model": EMBED, "input": texts})
        vectors = reply.get("embeddings", [])
        if (len(vectors) != len(texts) or not vectors or not 1 <= len(vectors[0]) <= 4096
                or any(len(v) != len(vectors[0]) or not all(math.isfinite(n) for n in v) for v in vectors)):
            raise ModelError("Ollama returned invalid embeddings.")
        return vectors

    async def generate(self, prompt, payload, schema):
        result = await self.request("POST", "/api/chat", json={
            "model": CHAT, "stream": False, "format": schema,
            "options": {"temperature": 0, "num_ctx": 8192, "num_predict": 1800},
            "messages": [{"role": "system", "content": prompt},
                         {"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
        })
        return result.get("message", {}).get("content", "")
