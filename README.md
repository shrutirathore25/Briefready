<div align="center">

# BriefReady

**Turn a vague client message into a clear project brief.**

Paste a request, and BriefReady separates what the client confirmed from what is unclear and what is missing. Every confirmed item is backed by the client's own words.

[![BriefReady live demo, click to open](docs/home.png)](https://YOUR-APP.vercel.app)

**[Open the live app](https://YOUR-APP.vercel.app)**

</div>

---

## Overview

A short message like *"Build a modern website for my business. Make it simple and attractive. I need it ASAP."* hides many open decisions. BriefReady reads the request and sorts it into three groups:

| Group | Meaning |
|---|---|
| **Confirmed** | Explicitly stated by the client, shown with the exact quote as evidence |
| **Unclear** | Mentioned, but vague ("modern", "ASAP", "cheap") |
| **Missing** | Important decisions the client never mentioned (budget, deadline, platform and so on) |

From that analysis it generates an editable project brief, a deliverables checklist and a prioritised list of questions to send back to the client.

[![BriefReady analysis tool](docs/tool.png)](https://YOUR-APP.vercel.app)

## Features

- **Evidence-based classification.** A requirement is only Confirmed if its quote appears word for word in the original message. Anything else is rejected.
- **Highlighted original text.** The client's exact words are highlighted next to the results.
- **Project-aware checks.** Missing items depend on the project type: website, mobile app, e-commerce, or logo and branding.
- **Editable output.** Edit the brief, tick and rename checklist items, and refine the questions.
- **Copy and export.** Copy the brief, checklist or questions, and download the brief as Markdown.
- **Recent briefs.** Analyses are saved in your own browser so you can reopen, rename or delete them. No account is needed.
- **Always returns a result.** If the AI service is unavailable, rule-based analysis still produces a full brief.

## How it works

1. The request is validated and the original wording is kept untouched.
2. An optional LLM proposes requirements and quotes the supporting words.
3. Every quote is checked against the original text, and unsupported items are discarded.
4. Rules flag vague wording, detect the project type and add the decisions still missing.
5. The brief, checklist and questions are generated for review and editing.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI, Pydantic, httpx |
| AI | Any OpenAI-compatible chat API (optional), such as Groq |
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
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                 # Windows: copy .env.example .env
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000` (interactive docs at `/docs`).

### Frontend

```bash
cd frontend
npm install
echo VITE_API_URL=http://localhost:8000 > .env
npm run dev
```

Open `http://localhost:5173`.

### Tests

```bash
cd backend
python -m pytest -q
```

## Configuration

The app works without any AI key, using rule-based analysis. To enable AI analysis, set these in `backend/.env`:

| Variable | Description |
|---|---|
| `LLM_BASE_URL` | OpenAI-compatible base URL, for example `https://api.groq.com/openai/v1` |
| `LLM_API_KEY` | Your provider API key |
| `LLM_MODEL` | Model name from your provider's model list |

The frontend reads `VITE_API_URL`, the address of the backend. Never commit `.env` files.

## API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service status and whether AI is enabled |
| `POST` | `/api/analyze` | Analyze a request (`{"text": "..."}`, 15 to 2000 characters) |

## Project structure

```
Briefready/
├── backend/
│   ├── app/            # FastAPI app: pipeline, rules, evidence check, LLM client
│   └── tests/
├── frontend/
│   └── src/            # React app
└── docs/               # README images
```

## Deployment

- **Backend (Render):** root directory `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, plus the `LLM_*` variables.
- **Frontend (Vercel):** root directory `frontend`, with `VITE_API_URL` set to the backend address.

---

<div align="center">

*The client's words stay the source of truth.*

</div>
