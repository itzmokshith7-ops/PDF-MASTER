from dataclasses import dataclass

from qdrant_client import QdrantClient, models


@dataclass(frozen=True)
class Passage:
    id: int
    page: int
    start: int
    text: str


def passages(pages):
    result = []
    for page in pages:
        start = 0
        while start < len(page.text):
            end = min(start + 620, len(page.text))
            if end < len(page.text):
                boundary = page.text.rfind(" ", start + 300, end)
                if boundary > start:
                    end = boundary
            if page.text[start:end].strip():
                result.append(Passage(len(result) + 1, page.page, start, page.text[start:end]))
            start = end
            while start < len(page.text) and page.text[start].isspace():
                start += 1
    return result


async def retrieve(ollama, chunks, question):
    vectors = await ollama.vectors([chunk.text for chunk in chunks] + [question])
    client = QdrantClient(":memory:")
    try:
        client.create_collection("passages", vectors_config=models.VectorParams(
            size=len(vectors[0]), distance=models.Distance.COSINE))
        client.upsert("passages", points=[
            models.PointStruct(id=chunk.id, vector=vec) for chunk, vec in zip(chunks, vectors)
        ])
        hits = client.query_points("passages", query=vectors[-1], limit=min(4, len(chunks))).points
        by_id = {chunk.id: chunk for chunk in chunks}
        return [by_id[hit.id] for hit in hits]
    finally:
        client.close()
