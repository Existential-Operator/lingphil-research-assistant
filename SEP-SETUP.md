# Local SEP API (sep-api)

LingPhil talks to the unofficial [writeonlycode/sep-api](https://github.com/writeonlycode/sep-api) via `SEP_API_BASE` in `.env` (default here: `http://localhost:5000/api/v1`).

The copy in `sep-api/` needs **MongoDB** and a first-time **scrape** of plato.stanford.edu (can take a long time; the API starts before scraping finishes).

## 1. MongoDB

**Option A — local (Windows)**

```powershell
winget install MongoDB.Server --accept-package-agreements --accept-source-agreements
```

Then ensure the MongoDB service is running (Services → **MongoDB**).

**Option B — MongoDB Atlas**

Create a free cluster, copy the connection string into `sep-api/.env` as `MONGODB_URI=...`.

## 2. Install and start sep-api

```powershell
cd "C:\Users\kskim\OneDrive - 전북대학교\CURSOR\Chatbot"
npm run sep:install
npm run sep:start
```

Leave this terminal open. On first run with an empty database, entries fill in gradually while the scraper runs.

## 3. Start LingPhil

In another terminal:

```powershell
npm start
```

Open **http://localhost:3000** → **Paper Search**. When `/api/health` reports `sep.available: true`, choose **SEP (unofficial)** or **All configured**.

## Troubleshooting

- `ECONNREFUSED` on port 5000 → run `npm run sep:start`.
- MongoDB connection errors → check `MONGODB_URI` in `sep-api/.env` and that MongoDB is running.
- Empty SEP results → wait for the scraper; watch the `sep:start` terminal for progress.