# BriefReady - From Unclear Requests to Clear Project Briefs
Paste a vague client request -> get Confirmed / Unclear / Missing, quoted evidence, an editable brief, a checklist and client questions.

## Run locally
Backend: `cd backend && python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt && cp .env.example .env && uvicorn app.main:app --reload`
Frontend: `cd frontend && npm install && cp .env.example .env && npm run dev`

Without an LLM key the app runs in rule-based mode; with a key it uses AI plus evidence verification.

## Tests
`cd backend && pip install -r requirements-dev.txt && pytest -q`

## Deploy
- Backend: Render -> New -> Blueprint (uses `render.yaml`), then set `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (optional; app works without them).
- Frontend: Vercel, Root Directory `frontend`, env `VITE_API_URL=https://YOUR-SERVICE.onrender.com` (no trailing slash). Redeploy after changing it.
- Keep awake: UptimeRobot ping on `/api/health` every 5 minutes.
