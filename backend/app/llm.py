import json
import re

import httpx

from . import config
from .schemas import AIProposal

SYSTEM = """You analyse a vague client request for a software/design project.
Return ONLY one JSON object, no markdown, in exactly this shape:
{"project_type": "website|mobile app|logo/design|other",
 "requirements": [{"text": "short requirement", "evidence": "EXACT words copied from the request"}],
 "unclear": [{"item": "what is vague", "evidence": "EXACT vague words copied from the request",
              "why": "why it is ambiguous", "question": "question to ask the client"}],
 "missing": [{"label": "important decision NOT mentioned", "why": "why it matters",
              "question": "question to ask the client"}]}
Rules:
1. "evidence" must be copied word-for-word from the request. Never paraphrase it.
2. "requirements" = only things the client explicitly stated. Never invent features.
3. "unclear" = stated but vague words (modern, simple, ASAP, attractive, soon...).
4. "missing" = 3 to 8 important decisions NOT mentioned (deadline, budget, pages, content, hosting...).
5. Keep every text short. Output JSON only."""


async def ask_llm(text: str) -> AIProposal:
    body = {
        "model": config.LLM_MODEL,
        "temperature": 0,
        "messages": [{"role": "system", "content": SYSTEM},
                     {"role": "user", "content": "Client request:\n" + text}],
    }
    headers = {"Authorization": "Bearer " + config.LLM_API_KEY}
    url = config.LLM_BASE_URL + "/chat/completions"
    async with httpx.AsyncClient(timeout=config.LLM_TIMEOUT) as client:
        r = await client.post(url, json=body, headers=headers)
        r.raise_for_status()
    content = r.json()["choices"][0]["message"]["content"]
    content = re.sub(r"```(?:json)?", "", content)
    start, end = content.find("{"), content.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("no JSON in model reply")
    return AIProposal.model_validate(json.loads(content[start:end + 1]))
