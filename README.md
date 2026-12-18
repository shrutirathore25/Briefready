# BriefReady

**Turn a vague client message into a clear project brief.**

BriefReady reads a client request and separates what the client confirmed from what is unclear and what is missing. Every confirmed item is backed by the client's own words.

**Live app:** https://briefready-coral-eight.vercel.app (no sign-in needed)

[![BriefReady home page](docs/home.png)](https://briefready-coral-eight.vercel.app)

---

## Overview

A short message such as *"Build a modern website for my business. Keep it simple and attractive. I need it ASAP."* hides many open decisions. BriefReady sorts every requirement into three groups:

| Group | Meaning |
| --- | --- |
| **Confirmed** | Stated explicitly by the client, shown with the exact quote as evidence |
| **Unclear** | Mentioned, but vague ("modern", "ASAP") |
| **Missing** | Important decisions never mentioned (budget, deadline, pages, hosting) |

From the analysis it generates an editable brief, a deliverables checklist and prioritised questions for the client.

A requirement is only Confirmed if its quote appears word for word in the original message. The AI proposes; the application's rules decide.

## Features

- Evidence-based Confirmed / Unclear / Missing classification with highlighted client words
- Confidence band (High / Medium / Low) on every item
- Project-aware missing-decision checks for websites, mobile apps, e-commerce and branding
- Editable brief, checklist and client questions
- Export to Markdown, Word (.docx) and PDF
- Client clarification link: the client answers open questions on a page with no sign-in, and answered items become Confirmed
- Version history with compare and restore
- Read-only share link
- Optional accounts (email and password, plus a demo account) with cloud-synced briefs
- Guest mode with briefs saved in the browser
- Rule-based fallback that still returns a full result if the AI service is unavailable

## Architecture

```
React + TypeScript (Vercel)  ──►  FastAPI (Render)  ──►  LLM API (optional)
          │
          └──────────────────►  Supabase (Auth + Postgres, row-level security)
```

**Analysis pipeline:** validate input → LLM proposal → schema validation → evidence matching against the original text → rules for vague wording, project type and missing decisions → confidence scoring → brief, checklist and questions.

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI, Pydantic, httpx |
| AI | Groq's OpenAI-compatible API (`openai/gpt-oss-120b`), optional |
| Accounts and storage | Supabase Auth and Postgres with row-level security |
| Hosting | Vercel (frontend), Render (backend) |

## Getting started

**Requirements:** Python 3.10+, Node.js 18+, Git

```bash
git clone https://github.com/shrutirathore25/Briefready.git
cd Briefready
```

### Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                  # Windows: copy .env.example .env
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000` (interactive docs at `/docs`). With the `LLM_*` values empty, the app uses rule-based analysis.

### Frontend

```bash
cd frontend
npm install
echo VITE_API_URL=http://localhost:8000 > .env
npm run dev
```

Open `http://localhost:5173`. Without Supabase variables the app runs in guest mode and hides the sign-in button.

### Tests

```bash
cd backend
python -m pytest -q
```

## Configuration

| Where | Variable | Description |
| --- | --- | --- |
| Backend | `LLM_BASE_URL` | OpenAI-compatible base URL, e.g. `https://api.groq.com/openai/v1` |
| Backend | `LLM_API_KEY` | Provider API key (optional) |
| Backend | `LLM_MODEL` | Model name |
| Frontend | `VITE_API_URL` | Backend address |
| Frontend | `VITE_SUPABASE_URL` | Supabase project URL (optional) |
| Frontend | `VITE_SUPABASE_ANON_KEY` | Supabase publishable key (optional) |
| Frontend | `VITE_DEMO_EMAIL`, `VITE_DEMO_PASSWORD` | Enables the demo account button (optional) |

Never commit `.env` files. Only the publishable Supabase key belongs in the frontend.

### Supabase setup (optional)

```sql
create table public.briefs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled',
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.briefs enable row level security;
create policy "own rows select" on public.briefs for select using (auth.uid() = user_id);
create policy "own rows insert" on public.briefs for insert with check (auth.uid() = user_id);
create policy "own rows update" on public.briefs for update using (auth.uid() = user_id);
create policy "own rows delete" on public.briefs for delete using (auth.uid() = user_id);
```

Enable the Email provider in Supabase Authentication.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service status and whether AI is enabled |
| `POST` | `/api/analyze` | Analyze a request. Body: `{"text": "..."}` (15 to 2000 characters) |

## Project structure

```
Briefready/
├── backend/     FastAPI app: pipeline, rules, evidence check, confidence, tests
├── frontend/    React app
├── docs/        Screenshots
└── render.yaml  Backend deployment settings
```

## Deployment

- **Backend (Render):** root `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, plus the `LLM_*` variables.
- **Frontend (Vercel):** root `frontend`, with `VITE_API_URL` set to the backend address and the optional Supabase variables. Variables are applied at build time, so redeploy after changing them.

---

*Team Vyora · TryHackingMe Hackathon · CodeEncoders India 2026*
