from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .pipeline import analyze
from .schemas import AnalyzeRequest, AnalyzeResponse

app = FastAPI(title="BriefReady API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/")
def root():
    return {"app": "BriefReady", "docs": "/docs"}


@app.get("/api/health")
def health():
    return {"status": "ok", "ai_enabled": config.LLM_ENABLED}


@app.post("/api/analyze", response_model=AnalyzeResponse)
async def analyze_endpoint(req: AnalyzeRequest):
    if not req.text.strip():
        raise HTTPException(400, "Request text is empty")
    try:
        return await analyze(req.text)
    except Exception:
        raise HTTPException(500, "Analysis failed. Please try again.")
