import asyncio
from app.pipeline import analyze

TESTS = [
 "Build a modern website for my business. It should be simple, attractive and mobile-friendly. I need it ASAP.",
 "I need a modern, mobile-friendly website with Home, About and Contact pages. It should be ready ASAP. I will provide the logo.",
 "Make me an online store to sell handmade candles. Budget is 20k. Deadline 30 December. Payments via UPI.",
]
for t in TESTS:
    r = asyncio.run(analyze(t))
    print("\n###", t[:50], "| mode:", r.mode)
    for i in r.items:
        print("  %-9s %-28s ev=%r" % (i.status, i.label[:28], i.evidence))
print(r.brief_markdown)
