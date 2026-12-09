"use strict";

const fs = require("fs");
const path = require("path");

const lines = [
  "LingPhil Verification Sample",
  "Authors: Kim Test and Lee Sample",
  "Year: 2024",
  "",
  "Research question: How can a short PDF verify upload and analysis?",
  "",
  "Main claim: A one-page test document is sufficient to confirm the pipeline.",
  "",
  "Evidence: This sentence appears on PDF page 1 as fixed test content.",
  "",
  "Method: Controlled sample text with known fields.",
  "",
  "Conclusion: If Gemini returns these strings, analysis used the uploaded file.",
  "",
  "Limitation (acknowledged in this sample): This is not a real journal article.",
];

function buildPdf(textLines) {
  const contentCommands = [];
  let y = 740;
  for (const line of textLines) {
    const safe = line.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    contentCommands.push(`1 0 0 1 72 ${y} Tm (${safe}) Tj`);
    y -= 16;
  }
  const stream = `BT /F1 11 Tf\n${contentCommands.join("\n")}\nET`;
  const streamLen = Buffer.byteLength(stream, "latin1");

  const parts = [];
  const add = (s) => parts.push(s);

  add("%PDF-1.4\n");
  const offsets = [0];

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  let pos = Buffer.byteLength(parts[0], "latin1");
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pos);
    const chunk = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    add(chunk);
    pos += Buffer.byteLength(chunk, "latin1");
  }

  const xrefPos = pos;
  add("xref\n");
  add(`0 ${objects.length + 1}\n`);
  add("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i++) {
    add(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  add("trailer\n");
  add(`<< /Size ${objects.length + 1} /Root 1 0 R >>\n`);
  add("startxref\n");
  add(`${xrefPos}\n`);
  add("%%EOF\n");

  return Buffer.from(parts.join(""), "latin1");
}

const out = path.join(__dirname, "lingphil-verification.pdf");
fs.writeFileSync(out, buildPdf(lines));
console.log("Wrote", out);