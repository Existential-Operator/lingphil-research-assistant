# LingPhil Research Assistant

A local web assistant for **linguistics, philosophy, and mathematics** research. It supports **Scopus paper search**, **AI chat**, **PDF analysis**, and **saved papers** (browser storage). API keys stay on the server in `.env` — they are never bundled into the front-end.

## Features (assignment core)

| Feature | How it works |
|--------|----------------|
| **Scopus search** | Server `GET /api/scopus/search?q=…` using `ELSEVIER_API_KEY` |
| **PDF summary** | Upload PDF → `POST /api/pdf/analyze` → OpenAI structured JSON |
| **Saved papers** | Saved in the browser (`localStorage` key `researchChat_savedPapers`); survives refresh |
| **AI chat** | `POST /api/chat` via OpenAI **Responses API** |

Additional optional sources: Semantic Scholar, OpenAlex, arXiv, unofficial SEP (see `WINDOWS-START.md`, `SEP-SETUP.md`).

## Technologies

- **Node.js** + **Express** (`server.js`)
- **OpenAI** SDK (Responses API) — `OPENAI_API_KEY`, `OPENAI_MODEL`
- **Elsevier Scopus** — `ELSEVIER_API_KEY`
- Static UI: `index.html`, `app.js`, `styles.css` (KaTeX via CDN)

## Prerequisites

- Node.js 18+
- API keys in `.env` (copy from `.env.example`)

## Run locally

```powershell
cd path\to\Chatbot
npm install
npm start
```

Open **http://localhost:3000** (do not open `index.html` as a file).

Windows notes: see `WINDOWS-START.md`.

## Verify core features

With the server running:

```powershell
npm run verify
```

## Production hosting

Set environment variables on your host (no `.env` in the repo):

| Variable | Purpose |
|----------|---------|
| `PORT` | HTTP port (platforms like Render/Heroku set this) |
| `HOST` | Bind address (default `0.0.0.0`) |
| `NODE_ENV` | `production` enables `trust proxy` |
| `OPENAI_API_KEY`, `ELSEVIER_API_KEY`, … | Same as local |
| `APP_ACCESS_TOKEN` | If set, all `/api/*` routes require header `X-App-Access-Token` or `Authorization: Bearer …` |

The server applies **rate limits** on API routes (general cap plus stricter limits on chat, PDF, and search).

## Security notes

- Never commit `.env`.
- Before pushing to GitHub, scan history for secrets (`git log -S "sk-"`, etc.).
- Saved papers and chat live in **browser localStorage** on each machine — not on the server.

## Project layout

```
server.js          # API proxy and static file server
app.js             # Front-end UI and localStorage
index.html
styles.css
test-fixtures/     # Sample PDF for verification scripts
scripts/           # verify-stage2.js
```

## License / academic use

Built for university research coursework. Respect Scopus, OpenAI, and publisher terms of use.