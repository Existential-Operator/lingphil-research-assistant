# LingPhil Research Chat — Windows startup

## 1. Node.js (one time)

This project needs **Node.js 18+**. If `node --version` fails in a new terminal, install LTS from [https://nodejs.org/](https://nodejs.org/), then **close and reopen** Cursor so PATH updates.

```powershell
node --version
npm --version
```

## 2. Install packages (first time, or after pulling changes)

In a terminal, go to the project folder:

```powershell
cd "C:\Users\kskim\OneDrive - 전북대학교\CURSOR\Chatbot"
npm install
```

## 3. API keys

Keep your keys in `.env` (already set). Do not commit `.env` to Git.

- `OPENAI_API_KEY` — OpenAI chat and PDF analysis (required for AI features)
- `OPENAI_MODEL` — e.g. `gpt-4o-mini` (default)
- `ELSEVIER_API_KEY` — Scopus paper search
- `SEMANTIC_SCHOLAR_API_KEY` — Semantic Scholar paper search (header `x-api-key`)
- `OPENALEX_API_KEY` — OpenAlex paper search (`Authorization: Bearer …`)
- **arXiv** — no key; server calls `https://export.arxiv.org/api/query` (queued: one request every 3s; repeated queries cached ~15 min)
- **SEP** — `SEP_API_BASE` in `.env` (e.g. `http://localhost:5000/api/v1`). See **SEP-SETUP.md** for local `npm run sep:start`. Auto-enabled only when reachable; otherwise use **Open SEP Search**.
- Other keys (e.g. legacy `GEMINI_API_KEY`) are left untouched but not used by the server

## 4. Start the app

```powershell
cd "C:\Users\kskim\OneDrive - 전북대학교\CURSOR\Chatbot"
npm start
```

Open in your browser:

**http://localhost:3000**

Use the sidebar tabs for **Chat**, **Paper Search**, **PDF Analysis**, and **Saved Papers**.

Stop the server with **Ctrl+C** in the terminal.

## 5. Restart later

Same as step 4: `cd` to the project folder, then `npm start`.

## 6. Original front-end backup

Before server integration, copies of `index.html`, `app.js`, and `styles.css` are in `backup-pre-server/` (not served by the website).