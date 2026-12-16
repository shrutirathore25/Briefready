import re

from . import config
from .confidence import score
from .evidence import locate
from .llm import ask_llm
from .rules import (MISSING_BY_TYPE, TOPIC_WORDS, detect_type, find_features,
                    find_vague)
from .schemas import AnalyzeResponse, CheckItem, Item, Question, Span

ORDER = {"High": 0, "Medium": 1, "Low": 2}


MAX_EXTRA_AI_MISSING = 2


def _overlap(a, b):
    return a[0] < b[1] and b[0] < a[1]


def _is_just_vague(text, span, vague_spans):
    """True if a 'confirmed' quote is only a vague word plus at most two other words
    (e.g. 'modern website', 'done before Diwali'): it belongs in Unclear, not Confirmed."""
    inside = [v for v in vague_spans if _overlap(span, v)]
    if not inside:
        return False
    rest = list(text[span[0]:span[1]])
    for vs, ve in inside:
        for k in range(max(vs, span[0]), min(ve, span[1])):
            rest[k - span[0]] = " "
    return len(re.findall(r"[A-Za-z0-9\u0900-\u097F]+", "".join(rest))) <= 2


NEG = (r"(?:do(?:n't| not)|dont)\s+(?:need|want|require)|\bno need\b|\bno\b|\bnot (?:needed|required)\b"
       r"|\bwithout\b|\bneed not\b")
HEDGE = r"\b(?:maybe|perhaps|possibly|might|not sure|if possible|if time|someday|in the future|later|optional)\b"


def _context(text, start, end):
    """'negated', 'hedged' or None, judged from the words around a feature in the same clause."""
    s = max(text.rfind(c, 0, start) for c in ".!?;\n") + 1
    before = text[s:start].replace("\u2019", "'")
    before = re.split(r"\bbut\b|\bhowever\b|\bexcept\b|,\s*(?:i|we)\s", before, flags=re.I)[-1]
    after = re.split(r"[.!?;\n]", text[end:end + 40])[0].replace("\u2019", "'")
    if re.search(NEG, before, re.I):
        return "negated"
    if re.search(HEDGE, before, re.I) or re.search(r"not sure|maybe|perhaps", after, re.I):
        return "hedged"
    return None


def _guarded_add(add, notes, text, status, label, sp, source, **kw):
    """Add a feature as confirmed unless the client negated or hedged it."""
    ctx = _context(text, sp[0], sp[1])
    if ctx == "negated":
        notes.append('Not confirmed: "%s" (the client said they do not need it).' % text[sp[0]:sp[1]])
    elif ctx == "hedged":
        add("unclear", label + " (client unsure)", sp,
            why="The client sounded unsure about this.",
            question="Do you want %s, or not?" % label.lower(), priority="Medium", source="rule")
    else:
        add(status, label, sp, source=source, **kw)


async def analyze(text: str) -> AnalyzeResponse:
    text = text.strip()
    items, notes, taken = [], [], []
    project_type, mode = "general", "fallback"

    def add(status, label, ev_span=None, **kw):
        span = Span(start=ev_span[0], end=ev_span[1]) if ev_span else None
        evidence = text[ev_span[0]:ev_span[1]] if ev_span else None
        items.append(Item(id="i%d" % (len(items) + 1), status=status, label=label,
                          evidence=evidence, span=span, **kw))
        if ev_span:
            taken.append((status, ev_span))

    proposal = None
    if config.LLM_ENABLED:
        try:
            proposal = await ask_llm(text)
            mode, project_type = "ai", proposal.project_type or "general"
        except Exception as exc:  # network, bad JSON, schema error -> fallback
            notes.append("AI step failed (%s); used rule-based analysis." % type(exc).__name__)
    else:
        notes.append("No AI key configured; used rule-based analysis.")

    vague = list(find_vague(text))
    vague_spans = [(v[0], v[1]) for v in vague]
    project_type = detect_type(text, project_type if mode == "ai" else "")
    ai_missing = []

    # 1) AI output: keep ONLY what is provable from the original text
    if proposal:
        for u in proposal.unclear:
            sp = locate(u.evidence, text)
            if sp:
                add("unclear", u.item, sp, why=u.why, question=u.question, source="ai")
            else:
                notes.append("Rejected unsupported AI item: " + u.item[:60])
        for r in proposal.requirements:
            sp = locate(r.evidence, text)
            if not sp:
                notes.append("Rejected unsupported AI requirement: " + r.text[:60])
            elif _is_just_vague(text, sp, vague_spans) or any(
                    st == "unclear" and _overlap(sp, usp) for st, usp in taken):
                notes.append("Moved vague wording to Unclear: " + r.text[:60])
            else:
                _guarded_add(add, notes, text, "confirmed", r.text, sp, "ai", priority="Medium")
        ai_missing = list(proposal.missing)

    # 2) Rules: vague words are ALWAYS flagged unclear
    for s, e, matched, why, q, prio in vague:
        if any(st == "unclear" and _overlap((s, e), sp) for st, sp in taken):
            continue
        add("unclear", matched if matched.isupper() else matched[0].upper() + matched[1:], (s, e),
            why=why, question=q, priority=prio, source="rule")

    # 3) Rules: explicit features become confirmed (never on top of vague or already-confirmed words)
    for s, e, matched, label in find_features(text):
        if any(_overlap((s, e), sp) for st, sp in taken):
            continue
        _guarded_add(add, notes, text, "confirmed", label, (s, e), "rule")

    # 4) Missing decisions: the checklist for THIS project type, minus anything the client mentioned
    checks = MISSING_BY_TYPE.get(project_type, MISSING_BY_TYPE["general"])
    for topic, label, pattern, q, prio, why in checks:
        if re.search(pattern, text, re.I):
            continue
        add("missing", label, why=why, question=q, priority=prio, source="rule")

    # 5) AI-suggested missing items: only extras that match no known topic (max 2).
    #    Anything matching a known topic is covered above (or was stated by the client).
    extras = 0
    for m in ai_missing:
        label = (m.label or "").strip()
        if not label or extras >= MAX_EXTRA_AI_MISSING:
            continue
        if any(re.search(TOPIC_WORDS[t], label, re.I) for t in TOPIC_WORDS if t in {c[0] for c in checks}):
            continue
        if any(re.search(w, label, re.I) for w in TOPIC_WORDS.values()):
            continue  # a known topic of another project type: not relevant here
        if any(i.status == "missing" and i.label.lower() == label.lower() for i in items):
            continue
        add("missing", label, why=m.why, question=m.question, priority="Medium", source="ai")
        extras += 1

    rule_spans = [(s, e) for s, e, *_ in find_features(text)] + vague_spans
    for it in items:
        agrees = bool(it.span) and any(_overlap((it.span.start, it.span.end), r) for r in rule_spans)
        it.confidence = score(it.status, it.source, rule_agrees=agrees,
                              project_rule=(project_type != "general"))

    return build(text, project_type, mode, notes, items)


def build(text, project_type, mode, notes, items) -> AnalyzeResponse:
    conf = [i for i in items if i.status == "confirmed"]
    unc = [i for i in items if i.status == "unclear"]
    mis = [i for i in items if i.status == "missing"]

    md = ["# Project Brief (Draft)", "", "## Original client request",
          "> " + text.replace("\n", "\n> "), "",
          "**Project type:** " + project_type, "", "## Confirmed requirements"]
    md += ['- %s  _(client said: "%s")_' % (i.label, i.evidence) for i in conf] or ["- None found"]
    md += ["", "## Unclear - needs clarification"]
    md += ['- %s - "%s": %s' % (i.label, i.evidence, i.why or "ambiguous") for i in unc] or ["- None"]
    md += ["", "## Missing - decisions to be confirmed"]
    md += ["- %s: To be confirmed%s" % (i.label, " (" + i.why + ")" if i.why else "") for i in mis] or ["- None"]

    qs = sorted(
        [Question(priority=i.priority, text=i.question or "Could you clarify: %s?" % i.label)
         for i in unc + mis], key=lambda q: ORDER.get(q.priority, 1))
    md += ["", "## Questions for the client"]
    md += ["%d. [%s] %s" % (n, q.priority, q.text) for n, q in enumerate(qs, 1)] or ["- None"]
    md += ["", "_Draft generated by BriefReady. Only confirmed items were stated by the client. "
               "Review and edit before sharing._"]

    checklist = [CheckItem(text=i.label) for i in conf]
    checklist += [CheckItem(text=i.label + ": To be confirmed", tbc=True) for i in unc + mis]
    return AnalyzeResponse(original=text, project_type=project_type, mode=mode, notes=notes,
                           items=items, brief_markdown="\n".join(md), checklist=checklist,
                           questions=qs)
