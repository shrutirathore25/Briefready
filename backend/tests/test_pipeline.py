"""Run from backend/: pytest -q   (pip install pytest)"""
import asyncio
from app import config, pipeline
from app.evidence import locate
from app.schemas import AIProposal

EX1 = "Build a modern website for my business. It should be simple, attractive and mobile-friendly. I need it ASAP."
EX2 = "I need a modern, mobile-friendly website with Home, About and Contact pages. It should be ready ASAP. I will provide the logo."
EX3 = "Make me an online store to sell handmade candles. Budget is 20k. Deadline 30 December. Payments via UPI."

def run(t):
    config.LLM_ENABLED = False
    return asyncio.run(pipeline.analyze(t))

def labels(r, status):
    return [i.label for i in r.items if i.status == status]

def test_example1():
    r = run(EX1)
    assert {"Modern", "Simple", "Attractive", "ASAP"} <= set(labels(r, "unclear"))
    assert "Mobile-friendly / responsive layout" in labels(r, "confirmed")
    assert len(labels(r, "missing")) >= 3

def test_example2_deadline_unclear_not_missing():
    r = run(EX2)
    assert not any("deadline" in l.lower() for l in labels(r, "missing"))
    assert any(l.startswith("Pages:") for l in labels(r, "confirmed"))

def test_example3_budget_deadline_not_missing():
    r = run(EX3)
    missing = " ".join(labels(r, "missing")).lower()
    assert "budget" not in missing and "deadline" not in missing
    assert "Online store / e-commerce" in labels(r, "confirmed")

def test_confirmed_always_has_evidence_and_missing_never():
    for t in (EX1, EX2, EX3):
        for i in run(t).items:
            if i.status == "confirmed": assert i.evidence
            if i.status == "missing": assert i.evidence is None

def test_evidence_must_exist_in_original():
    assert locate("book classes", "We want users to book classes.")
    assert locate("dark mode", "We want users to book classes.") is None
    assert locate("class", "We want users to book classes.") is None  # whole-word only

def test_ai_hallucination_rejected(monkeypatch=None):
    text = "We want a clean app for gym members to book classes."
    async def fake(_):
        return AIProposal.model_validate({"project_type": "mobile app", "requirements": [
            {"text": "Booking", "evidence": "book classes"},
            {"text": "Dark mode", "evidence": "dark mode support"}]})
    config.LLM_ENABLED = True
    orig = pipeline.ask_llm; pipeline.ask_llm = fake
    try:
        r = asyncio.run(pipeline.analyze(text))
    finally:
        pipeline.ask_llm = orig; config.LLM_ENABLED = False
    assert r.mode == "ai"
    assert "Booking" in labels(r, "confirmed") and "Dark mode" not in labels(r, "confirmed")
    assert any("Rejected" in n for n in r.notes)

def test_ai_failure_falls_back():
    async def boom(_): raise RuntimeError("down")
    config.LLM_ENABLED = True
    orig = pipeline.ask_llm; pipeline.ask_llm = boom
    try:
        r = asyncio.run(pipeline.analyze(EX1))
    finally:
        pipeline.ask_llm = orig; config.LLM_ENABLED = False
    assert r.mode == "fallback" and r.items
