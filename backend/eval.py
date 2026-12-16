import asyncio, json, sys
from app import config
config.LLM_ENABLED = False          # rule-based mode: repeatable numbers
from app.pipeline import analyze

SHOW = "--show" in sys.argv
cases = json.load(open("tests/cases.json", encoding="utf-8-sig"))

def hit(items, status, key):
    return any(i.status == status and key in i.label.lower() for i in items)

found = wanted = 0
per = {"confirmed": [0, 0], "unclear": [0, 0], "missing": [0, 0]}
unsupported = total = wrong_missing = wrong_confirmed = 0
problems = []

for c in cases:
    r = asyncio.run(analyze(c["text"]))
    if SHOW:
        print("\n==", c["id"])
        for i in r.items:
            print("  %-9s %-40s ev=%r" % (i.status, i.label[:40], i.evidence))
    for i in r.items:
        total += 1
        if i.status in ("confirmed", "unclear") and (not i.evidence or i.evidence.lower() not in c["text"].lower()):
            unsupported += 1
    for status in per:
        for key in c.get(status, []):
            wanted += 1; per[status][1] += 1
            if hit(r.items, status, key):
                found += 1; per[status][0] += 1
            else:
                problems.append((c["id"], "MISSED", status, key))
    for key in c.get("not_confirmed", []):
        if hit(r.items, "confirmed", key):
            wrong_confirmed += 1
            problems.append((c["id"], "WRONG: confirmed but client did not ask for it", "confirmed", key))
    for key in c.get("not_missing", []):
        if hit(r.items, "missing", key):
            wrong_missing += 1
            problems.append((c["id"], "WRONG: stated but reported missing", "missing", key))

print("\ncases=%d  items=%d" % (len(cases), total))
print("overall recall: %d/%d = %.0f%%" % (found, wanted, 100 * found / max(wanted, 1)))
for s, (a, b) in per.items():
    print("  %-9s %d/%d" % (s, a, b))
print("unsupported evidence: %d of %d items (must be 0)" % (unsupported, total))
print("stated-but-reported-missing: %d" % wrong_missing)
print("wrongly-confirmed: %d" % wrong_confirmed)
for p in problems: print(p)
sys.exit(1 if unsupported else 0)