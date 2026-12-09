"use strict";

const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const BASE = process.env.LINGPHIL_BASE || "http://localhost:3000";

async function main() {
  const results = [];
  const hasKey = Boolean((process.env.OPENAI_API_KEY || "").trim());

  const health = await fetch(`${BASE}/api/health`);
  const healthData = await health.json();
  results.push({
    test: "health_openai",
    ok: health.ok && healthData.openai === hasKey,
    detail: hasKey ? `model ${healthData.model}` : "OPENAI_API_KEY empty in .env",
  });

  const scopus = await fetch(`${BASE}/api/scopus/search?q=topology`);
  const scopusData = await scopus.json();
  results.push({
    test: "scopus",
    ok: scopus.ok && (scopusData.results || []).length > 0,
    detail: scopus.ok ? `${scopusData.results.length} results` : scopus.status,
  });

  if (!hasKey) {
    results.push({ test: "chat_derivative", ok: false, detail: "skipped — set OPENAI_API_KEY in .env" });
    results.push({ test: "pdf_math", ok: false, detail: "skipped — set OPENAI_API_KEY in .env" });
  } else {
    const chat = await fetch(`${BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: "mathematics",
        researchNotes: "",
        messages: [
          {
            role: "user",
            content:
              "Find the derivative of x^3. Show the result using LaTeX as $3x^2$ in your answer. Reply in one short paragraph.",
          },
        ],
      }),
    });
    const chatData = await chat.json().catch(() => ({}));
    const reply = chatData.reply || "";
    const hasDerivative =
      /3x\s*\^?\s*2|3x\^{2}|\\frac\{d\}/i.test(reply) || reply.includes("3x^2");
    results.push({
      test: "chat_derivative",
      ok: chat.ok && hasDerivative,
      detail: chat.ok ? reply.slice(0, 80) : chatData.error || chat.status,
    });

    const mathPdf = path.join(__dirname, "..", "test-fixtures", "lingphil-math-test.pdf");
    if (!fs.existsSync(mathPdf)) {
      require("../test-fixtures/create-math-test-pdf.js");
    }
    const buf = fs.readFileSync(mathPdf);
    const form = new FormData();
    form.append("pdf", new Blob([buf], { type: "application/pdf" }), "lingphil-math-test.pdf");
    form.append("subject", "mathematics");
    const pdfRes = await fetch(`${BASE}/api/pdf/analyze`, { method: "POST", body: form });
    const pdfData = await pdfRes.json().catch(() => ({}));
    const theorems = pdfData.analysis?.mainTheorems || "";
    const paper = pdfData.analysis?.paperStatements || [];
    const okPdf =
      pdfRes.ok &&
      (/3x\^2|3x\s*\^?\s*2|power rule/i.test(String(theorems)) ||
        paper.some((p) => /3x|Theorem 1|x\^3/i.test(String(p.statement || ""))));
    results.push({
      test: "pdf_math",
      ok: okPdf,
      detail: pdfRes.ok ? String(theorems).slice(0, 100) : pdfData.error || pdfRes.status,
    });
  }

  for (const r of results) {
    console.log(`${r.ok ? "PASS" : "FAIL"} ${r.test}: ${r.detail}`);
  }
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});