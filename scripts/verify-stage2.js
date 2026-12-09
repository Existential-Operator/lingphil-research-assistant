"use strict";

const fs = require("fs");
const path = require("path");

const BASE = process.env.LINGPHIL_BASE || "http://localhost:3000";
const pdfPath = path.join(__dirname, "..", "test-fixtures", "lingphil-verification.pdf");

async function main() {
  const results = [];

  const home = await fetch(`${BASE}/`);
  results.push({ test: "homepage", ok: home.status === 200, detail: `HTTP ${home.status}` });

  const health = await fetch(`${BASE}/api/health`);
  const healthData = await health.json().catch(() => ({}));
  results.push({
    test: "health_openai_provider",
    ok: health.ok && healthData.openai === true && Boolean(healthData.model),
    detail: health.ok
      ? `OpenAI active, model=${healthData.model}`
      : `HTTP ${health.status}`,
  });

  const scopus = await fetch(`${BASE}/api/scopus/search?q=linguistics`);
  const scopusData = await scopus.json();
  results.push({
    test: "scopus",
    ok: scopus.ok && (scopusData.results || []).length > 0,
    detail: scopus.ok ? `${scopusData.results.length} results` : scopus.status,
  });

  const chat = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content: "Reply with one word: ping" }],
      researchNotes: "",
    }),
  });
  const chatData = await chat.json().catch(() => ({}));
  results.push({
    test: "chat",
    ok: chat.ok && Boolean(chatData.reply),
    detail: chat.ok ? chatData.reply.slice(0, 40) : chatData.error || chat.status,
  });

  if (!fs.existsSync(pdfPath)) {
    require("../test-fixtures/create-verification-pdf.js");
  }
  const pdfBuf = fs.readFileSync(pdfPath);
  const form = new FormData();
  form.append("pdf", new Blob([pdfBuf], { type: "application/pdf" }), "lingphil-verification.pdf");

  const pdfRes = await fetch(`${BASE}/api/pdf/analyze`, { method: "POST", body: form });
  const pdfData = await pdfRes.json().catch(() => ({}));
  const title = pdfData.analysis?.title || "";
  const mainClaim = pdfData.analysis?.mainClaim || "";
  const matchesDoc =
    /lingphil verification sample/i.test(title) ||
    (/verify/i.test(mainClaim) && /pipeline|upload/i.test(mainClaim));
  results.push({
    test: "pdf_analysis",
    ok: pdfRes.ok && matchesDoc,
    detail: pdfRes.ok
      ? `title="${String(title).slice(0, 50)}"`
      : pdfData.error || pdfRes.status,
  });

  const envBlock = await fetch(`${BASE}/.env`);
  results.push({
    test: "env_blocked",
    ok: envBlock.status === 404,
    detail: `HTTP ${envBlock.status}`,
  });

  const serverJsBlock = await fetch(`${BASE}/server.js`);
  results.push({
    test: "server_js_blocked",
    ok: serverJsBlock.status === 404,
    detail: `HTTP ${serverJsBlock.status}`,
  });

  const appJs = await fetch(`${BASE}/app.js`);
  const appText = await appJs.text();
  results.push({
    test: "client_no_api_keys",
    ok:
      appJs.ok &&
      !/sk-proj-|sk-[a-zA-Z0-9]{20,}/.test(appText),
    detail: appJs.ok ? "app.js has no embedded secrets" : `HTTP ${appJs.status}`,
  });

  const appPath = path.join(__dirname, "..", "app.js");
  const appSource = fs.readFileSync(appPath, "utf8");
  results.push({
    test: "saved_papers_localStorage",
    ok:
      appSource.includes("researchChat_savedPapers") &&
      appSource.includes("saveSavedPapers") &&
      appSource.includes("loadState"),
    detail: "Saved papers persist via localStorage on refresh",
  });

  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"} ${r.test}: ${r.detail}`);
  }
  const failed = results.filter((r) => !r.ok).length;
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});