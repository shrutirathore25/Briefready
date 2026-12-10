import asyncio
from app import config, pipeline
from app.schemas import AIProposal


def run(text, proposal=None):
    """Run the pipeline; proposal=None -> rule-based mode, else a fake AI reply."""
    if proposal is None:
        config.LLM_ENABLED = False
    else:
        config.LLM_ENABLED = True

        async def fake(_t):
            return AIProposal.model_validate(proposal)
        pipeline.ask_llm = fake
    return asyncio.run(pipeline.analyze(text))


def labels(r, status):
    return [i.label for i in r.items if i.status == status]


BAKERY = "I need a modern website for my bakery with Home, Menu and Contact pages. My budget is 30k. I want it done before Diwali. I will provide the photos."
GYM = "We want an Android app for our gym members to book classes and see their schedule. Needs push notifications. Make it user-friendly and cheap. Launch by 15 January."


def test_vague_words_are_never_also_confirmed():
    ai = {"project_type": "website",
          "requirements": [
              {"text": "modern website", "evidence": "modern website"},
              {"text": "completion before Diwali", "evidence": "done before Diwali"},
              {"text": "budget is 30k", "evidence": "budget is 30k"}],
          "unclear": [{"item": "modern", "evidence": "modern", "why": "x", "question": "q"}],
          "missing": []}
    r = run(BAKERY, ai)
    conf = " | ".join(labels(r, "confirmed")).lower()
    assert "modern" not in conf and "diwali" not in conf
    assert "budget is 30k" in conf
    unc = " | ".join(labels(r, "unclear")).lower()
    assert "modern" in unc and "diwali" in unc


def test_no_span_is_in_two_panels():
    r = run(BAKERY, {"project_type": "website", "requirements": [
        {"text": "modern website", "evidence": "modern website"}], "unclear": [], "missing": []})
    spans = [(i.span.start, i.span.end) for i in r.items if i.span]
    for a in range(len(spans)):
        for b in range(a + 1, len(spans)):
            assert not (spans[a][0] < spans[b][1] and spans[b][0] < spans[a][1])


def test_mobile_app_gets_app_questions_not_website_ones():
    r = run(GYM)
    assert r.project_type == "mobile app"
    miss = " | ".join(labels(r, "missing"))
    assert "Pages and features" not in miss and "Hosting and domain" not in miss
    assert "Login" in miss and "Budget" in miss
    assert "Platforms" not in miss          # client said Android
    assert "Exact deadline" not in miss     # client said 15 January
    assert "Push notifications" in labels(r, "confirmed")


def test_ai_missing_is_capped_and_deduplicated():
    ai = {"project_type": "mobile app", "requirements": [], "unclear": [],
          "missing": [{"label": l} for l in [
              "overall budget", "platform scope", "authentication method", "backend services",
              "design assets", "maintenance & support", "content provision", "analytics",
              "admin tools", "Pages and features", "Hosting and domain"]]}
    r = run(GYM, ai)
    miss = labels(r, "missing")
    assert len(miss) <= 8
    assert len({m.lower() for m in miss}) == len(miss)
    assert "Pages and features" not in miss
    assert sum(1 for i in r.items if i.status == "missing" and i.source == "ai") <= 2


def test_stated_budget_and_deadline_are_not_missing():
    r = run("Make me an online store to sell handmade candles. Budget is 20k. Deadline 30 December. Payments via UPI.")
    assert r.project_type == "e-commerce"
    miss = " | ".join(labels(r, "missing"))
    assert "Budget" not in miss and "deadline" not in miss.lower() and "Payment" not in miss


def test_logo_project():
    r = run("I need a logo for my new cafe. Keep it minimal and elegant, ready soon.")
    assert r.project_type == "logo/branding"
    miss = " | ".join(labels(r, "missing"))
    assert "File formats" in miss and "Pages and features" not in miss


def test_missing_items_never_carry_evidence_and_original_unchanged():
    r = run(GYM)
    assert all(i.evidence is None for i in r.items if i.status == "missing")
    assert r.original == GYM


def test_ai_failure_still_returns_full_result():
    config.LLM_ENABLED = True

    async def boom(_t):
        raise RuntimeError("down")
    pipeline.ask_llm = boom
    r = asyncio.run(pipeline.analyze(BAKERY))
    assert r.mode == "fallback" and r.items and r.brief_markdown
