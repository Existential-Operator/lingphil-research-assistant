(function () {
  "use strict";

  const STORAGE = {
    messages: "researchChat_messages",
    topic: "researchChat_topic",
    saved: "researchChat_savedPapers",
    activeTab: "researchChat_activeTab",
    subject: "researchChat_subject",
  };

  const els = {
    messages: document.getElementById("messages"),
    composer: document.getElementById("composer"),
    input: document.getElementById("user-input"),
    send: document.getElementById("btn-send"),
    topic: document.getElementById("research-topic"),
    subjectSelect: document.getElementById("subject-select"),
    savedSubjectFilter: document.getElementById("saved-subject-filter"),
    promptListItems: document.querySelectorAll("#prompt-list li"),
    status: document.getElementById("api-status"),
    statusText: document.getElementById("api-status-text"),
    exportBtn: document.getElementById("btn-export"),
    clearBtn: document.getElementById("btn-clear"),
    sidebarPrompts: document.getElementById("sidebar-prompts"),
    sidebarChatActions: document.getElementById("sidebar-chat-actions"),
    navBtns: document.querySelectorAll(".main-nav__btn"),
    panels: document.querySelectorAll(".panel"),
    paperForm: document.getElementById("paper-search-form"),
    paperSource: document.getElementById("paper-source"),
    paperQuery: document.getElementById("paper-query"),
    paperBtn: document.getElementById("paper-search-btn"),
    paperStatus: document.getElementById("paper-search-status"),
    paperResults: document.getElementById("paper-results"),
    paperSourceSep: document.getElementById("paper-source-sep"),
    sepPanel: document.getElementById("sep-panel"),
    sepAvailability: document.getElementById("sep-availability"),
    sepOpenSearch: document.getElementById("sep-open-search"),
    arxivAttribution: document.getElementById("arxiv-attribution"),
    pdfFile: document.getElementById("pdf-file"),
    pdfFilename: document.getElementById("pdf-filename"),
    pdfAnalyzeBtn: document.getElementById("pdf-analyze-btn"),
    pdfStatus: document.getElementById("pdf-status"),
    pdfAnalysis: document.getElementById("pdf-analysis"),
    pdfAnalysisBody: document.getElementById("pdf-analysis-body"),
    pdfPageRefLabel: document.getElementById("pdf-page-ref-label"),
    pdfSaveBtn: document.getElementById("pdf-save-btn"),
    savedList: document.getElementById("saved-list"),
    savedEmpty: document.getElementById("saved-empty"),
  };

  let history = [];
  let savedPapers = [];
  let lastSearchResults = [];
  /** @type {null | { filename: string, analysis: object, subject?: string }} */
  let lastPdfAnalysis = null;

  let busy = false;
  let paperBusy = false;
  let pdfBusy = false;
  let serverHealth = null;

  function getSubject() {
    return els.subjectSelect?.value || "interdisciplinary";
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE.messages);
      if (raw) history = JSON.parse(raw);
    } catch {
      history = [];
    }
    els.topic.value = localStorage.getItem(STORAGE.topic) || "";
    const sub = localStorage.getItem(STORAGE.subject);
    if (sub && els.subjectSelect) els.subjectSelect.value = sub;
    try {
      const saved = localStorage.getItem(STORAGE.saved);
      if (saved) savedPapers = JSON.parse(saved);
    } catch {
      savedPapers = [];
    }
    const tab = localStorage.getItem(STORAGE.activeTab) || "chat";
    switchTab(tab, { save: false });
    updatePromptVisibility();
  }

  function saveMessages() {
    localStorage.setItem(STORAGE.messages, JSON.stringify(history));
  }

  function saveSavedPapers() {
    localStorage.setItem(STORAGE.saved, JSON.stringify(savedPapers));
  }

  function normalizeKeyPart(s) {
    return (s || "").toLowerCase().replace(/\s+/g, " ").trim();
  }

  const PAPER_SOURCE_PATH = {
    scopus: "/api/scopus/search",
    semanticscholar: "/api/semanticscholar/search",
    openalex: "/api/openalex/search",
    arxiv: "/api/arxiv/search",
    sep: "/api/sep/search",
  };

  const PAPER_SOURCE_LABEL = {
    scopus: "Scopus",
    semanticscholar: "Semantic Scholar",
    openalex: "OpenAlex",
    arxiv: "arXiv",
    sep: "SEP (unofficial)",
  };

  const PAPER_SOURCE_HEALTH = {
    scopus: "scopus",
    semanticscholar: "semanticScholar",
    openalex: "openAlex",
    arxiv: "arxiv",
  };

  const PAPER_SOURCES_BASE = ["scopus", "semanticscholar", "openalex", "arxiv"];

  function stanfordSepSearchUrl(q) {
    const query = (q || "").trim();
    if (!query) return "https://plato.stanford.edu/search/search.html";
    return `https://plato.stanford.edu/search/searcher.py?query=${encodeURIComponent(query)}`;
  }

  function getPaperSources() {
    const list = [...PAPER_SOURCES_BASE];
    if (serverHealth?.sep?.available) list.push("sep");
    return list;
  }

  function isPaperSourceReady(source) {
    if (source === "sep") return Boolean(serverHealth?.sep?.available);
    if (source === "arxiv") return serverHealth?.arxiv !== false;
    const key = PAPER_SOURCE_HEALTH[source];
    return Boolean(serverHealth?.[key]);
  }

  const ACCESS_TOKEN_STORAGE = "lingphil_access_token";

  async function apiFetch(url, options = {}) {
    const headers = new Headers(options.headers || {});
    const token = sessionStorage.getItem(ACCESS_TOKEN_STORAGE);
    if (token) headers.set("X-App-Access-Token", token);
    let res = await fetch(url, { ...options, headers });
    if (res.status === 401 && serverHealth?.authRequired) {
      const entered = window.prompt(
        "This deployment requires an access token (set by your instructor or host):"
      );
      if (entered && entered.trim()) {
        sessionStorage.setItem(ACCESS_TOKEN_STORAGE, entered.trim());
        headers.set("X-App-Access-Token", entered.trim());
        res = await fetch(url, { ...options, headers });
      }
    }
    return res;
  }

  function formatIsoDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function paperAbstractHtml(p) {
    if (!p.abstract) return "";
    const label = p.searchSource === "sep" ? "Preamble" : "Abstract";
    return `
      <details class="paper-card__abstract">
        <summary>${escapeHtml(label)}</summary>
        <p>${escapeHtml(p.abstract)}</p>
      </details>
    `;
  }

  function dedupeKey(record) {
    if (record.sepId) return `sep:${normalizeKeyPart(record.sepId)}`;
    if (record.arxivId) return `arxiv:${normalizeKeyPart(record.arxivId)}`;
    if (record.openAlexId) return `openalex:${normalizeKeyPart(record.openAlexId)}`;
    if (record.s2PaperId) return `s2:${normalizeKeyPart(record.s2PaperId)}`;
    if (record.doi) return `doi:${normalizeKeyPart(record.doi)}`;
    if (record.link) return `link:${normalizeKeyPart(record.link)}`;
    return `meta:${normalizeKeyPart(record.title)}|${record.year || ""}|${record.source}`;
  }

  function switchTab(tabId, { save = true } = {}) {
    const allowed = new Set(["chat", "search", "pdf", "saved"]);
    const tab = allowed.has(tabId) ? tabId : "chat";

    els.navBtns.forEach((btn) => {
      const on = btn.getAttribute("data-tab") === tab;
      btn.classList.toggle("main-nav__btn--active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });

    els.panels.forEach((panel) => {
      const on = panel.getAttribute("data-panel") === tab;
      panel.classList.toggle("panel--active", on);
      panel.hidden = !on;
    });

    const showChatExtras = tab === "chat";
    els.sidebarPrompts.hidden = !showChatExtras;
    els.sidebarChatActions.hidden = !showChatExtras;

    if (save) localStorage.setItem(STORAGE.activeTab, tab);
  }

  function updatePromptVisibility() {
    const subject = getSubject();
    els.promptListItems.forEach((li) => {
      const allowed = (li.getAttribute("data-subjects") || "").split(",");
      li.hidden = !allowed.includes(subject);
    });
  }

  function escapeHtml(text) {
    const d = document.createElement("div");
    d.textContent = text == null ? "" : String(text);
    return d.innerHTML;
  }

  function protectMath(text) {
    const store = [];
    let i = 0;
    const patterns = [
      /\$\$[\s\S]+?\$\$/g,
      /\\\[[\s\S]+?\\\]/g,
      /\\\([\s\S]+?\\\)/g,
      /\$[^$\n]+?\$/g,
    ];
    let out = String(text);
    for (const re of patterns) {
      out = out.replace(re, (match) => {
        const token = `@@MATH${i}@@`;
        store.push({ token, match });
        i += 1;
        return token;
      });
    }
    return { out, store };
  }

  function restoreMath(html, store) {
    let result = html;
    for (const { token, match } of store) {
      result = result.split(token).join(match);
    }
    return result;
  }

  function formatRichContent(text) {
    const { out, store } = protectMath(text);
    let s = escapeHtml(out);
    s = s.replace(/^### (.+)$/gm, '<p class="msg-h2">$1</p>');
    s = s.replace(/^## (.+)$/gm, '<p class="msg-h2">$1</p>');
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/```([\s\S]*?)```/g, "<pre><code>$1</code></pre>");
    const lines = s.split("\n");
    const parts = [];
    let inList = false;
    for (const line of lines) {
      const m = line.match(/^- (.+)$/);
      if (m) {
        if (!inList) {
          parts.push("<ul>");
          inList = true;
        }
        parts.push(`<li>${m[1]}</li>`);
      } else {
        if (inList) {
          parts.push("</ul>");
          inList = false;
        }
        if (line.trim() && !line.startsWith("<")) {
          parts.push(`<p>${line}</p>`);
        } else if (line.trim()) {
          parts.push(line);
        }
      }
    }
    if (inList) parts.push("</ul>");
    return restoreMath(parts.join("\n"), store);
  }

  function typesetMath(root) {
    if (!root || typeof window.renderMathInElement !== "function") return;
    try {
      renderMathInElement(root, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false },
          { left: "$", right: "$", display: false },
        ],
        throwOnError: false,
        strict: "ignore",
      });
    } catch {
      /* keep page usable if KaTeX fails */
    }
  }

  function setBubbleContent(bubble, rawText, { isUser = false } = {}) {
    if (isUser) {
      bubble.innerHTML = `<p>${escapeHtml(rawText)}</p>`;
      return;
    }
    bubble.innerHTML = formatRichContent(rawText);
    typesetMath(bubble);
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      els.messages.scrollTop = els.messages.scrollHeight;
    });
  }

  function appendMessage(role, content, { skipHistory = false } = {}) {
    if (!skipHistory && role !== "system") {
      history.push({ role, content });
      saveMessages();
    }

    const article = document.createElement("article");
    article.className = `message message--${role}`;
    const avatar = role === "user" ? "U" : "φ";
    article.innerHTML = `
      <div class="message__avatar" aria-hidden="true">${avatar}</div>
      <div class="message__bubble"></div>
    `;
    const bubble = article.querySelector(".message__bubble");
    setBubbleContent(bubble, content, { isUser: role === "user" });
    els.messages.appendChild(article);
    scrollToBottom();
    return article;
  }

  function showTyping() {
    const article = document.createElement("article");
    article.className = "message message--assistant message--typing";
    article.id = "typing-indicator";
    article.innerHTML = `
      <div class="message__avatar" aria-hidden="true">φ</div>
      <div class="message__bubble">
        <div class="typing-dots" aria-label="Generating reply">
          <span></span><span></span><span></span>
        </div>
      </div>
    `;
    els.messages.appendChild(article);
    scrollToBottom();
  }

  function hideTyping() {
    document.getElementById("typing-indicator")?.remove();
  }

  function setPanelStatus(el, text, { error = false } = {}) {
    el.textContent = text;
    el.classList.remove("visually-hidden", "panel__status--error");
    if (error) el.classList.add("panel__status--error");
    if (!text) el.classList.add("visually-hidden");
  }

  async function fetchHealth() {
    try {
      const res = await apiFetch("/api/health");
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      serverHealth = await res.json();
    } catch {
      serverHealth = null;
    }
    updateStatus();
    syncPaperSearchUi();
  }

  function syncPaperSearchUi() {
    const sepOn = Boolean(serverHealth?.sep?.available);
    if (els.paperSourceSep) {
      els.paperSourceSep.hidden = !sepOn;
      els.paperSourceSep.disabled = !sepOn;
    }
    if (els.sepAvailability) {
      els.sepAvailability.textContent =
        serverHealth?.sep?.message ||
        "Checks unofficial SEP API availability on the server (not affiliated with Stanford).";
    }
    updateSepOpenSearchLink();
  }

  function updateSepOpenSearchLink() {
    if (!els.sepOpenSearch) return;
    const q = els.paperQuery?.value.trim() || "";
    els.sepOpenSearch.href = stanfordSepSearchUrl(q);
  }

  function updateStatus() {
    if (!serverHealth) {
      els.status.classList.remove("status--online");
      els.statusText.textContent = "Server not connected — run npm start";
      return;
    }
    const parts = [];
    if (serverHealth.openai) {
      parts.push(`OpenAI · ${serverHealth.model || "ready"}`);
      els.status.classList.add("status--online");
    } else {
      parts.push("OpenAI not configured (.env)");
      els.status.classList.remove("status--online");
    }
    if (serverHealth.scopus) parts.push("Scopus ready");
    if (serverHealth.semanticScholar) parts.push("S2 ready");
    if (serverHealth.openAlex) parts.push("OpenAlex ready");
    if (serverHealth.arxiv) parts.push("arXiv ready");
    els.statusText.textContent = parts.join(" · ");
  }

  async function callChatApi() {
    const res = await apiFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: history.slice(-40),
        researchNotes: els.topic.value.trim(),
        subject: getSubject(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Chat request failed (HTTP ${res.status}).`);
    if (!data.reply) throw new Error("Empty reply from server.");
    return data.reply;
  }

  async function handleSend(text) {
    const userText = text.trim();
    if (!userText || busy) return;

    if (!serverHealth?.openai) {
      appendMessage(
        "assistant",
        `**Cannot send chat**: OpenAI is not available. Start the server with \`npm start\` and set \`OPENAI_API_KEY\` in \`.env\` (see \`OPENAI_MODEL\`).`
      );
      return;
    }

    busy = true;
    els.send.disabled = true;
    appendMessage("user", userText);
    showTyping();

    try {
      const reply = await callChatApi();
      hideTyping();
      appendMessage("assistant", reply);
    } catch (err) {
      hideTyping();
      appendMessage("assistant", `**Error**\n\n${err instanceof Error ? err.message : String(err)}`);
    } finally {
      busy = false;
      els.send.disabled = false;
    }
  }

  function subjectLabel(value) {
    if (!value) return "";
    const map = {
      linguistics: "Linguistics",
      philosophy: "Philosophy",
      mathematics: "Mathematics",
      interdisciplinary: "Interdisciplinary",
    };
    return map[value] || value;
  }

  function analysisToSummaryMarkdown(a, subject) {
    const lines = [];
    const add = (label, val) => {
      if (val) lines.push(`**${label}:** ${val}`);
    };
    add("Title", a.title);
    add("Authors", a.authors);
    add("Year", a.year);
    add("Research question", a.researchQuestion);
    if (subject === "mathematics") {
      add("Definitions & notation", a.definitionsNotation);
      add("Assumptions", a.assumptions);
      add("Main theorems", a.mainTheorems);
      add("Proof strategy", a.proofStrategy);
      add("Examples / counterexamples", a.examplesCounterexamples);
      add("Contributions", a.contributions);
    } else {
      add("Main claim / findings", a.mainClaim);
      add("Evidence", a.evidence);
      add("Analysis / method", a.analysisMethod);
      add("Conclusions", a.conclusions);
    }
    add("Limitations", a.limitations);
    if (a.assistantNotes) add("Assistant notes", a.assistantNotes);
    if (a.coverageNote) lines.push(`**Coverage:** ${a.coverageNote}`);
    if (Array.isArray(a.paperStatements) && a.paperStatements.length) {
      lines.push("**Paper statements:**");
      for (const st of a.paperStatements) {
        lines.push(
          `- ${st.label || "Statement"} (PDF p. ${st.pdfPages || "?"}): ${st.statement || ""}`
        );
      }
    }
    if (Array.isArray(a.pdfPageRefs) && a.pdfPageRefs.length) {
      lines.push("**PDF page references:**");
      for (const ref of a.pdfPageRefs) {
        lines.push(`- ${ref.topic || "Topic"}: PDF pages ${ref.pages || "?"} — ${ref.note || ""}`);
      }
    }
    return lines.join("\n\n");
  }

  function analysisBlock(label, val) {
    const inner = val
      ? `<div class="analysis-block__content">${formatRichContent(String(val))}</div>`
      : '<span class="muted">Not identified</span>';
    return `<section class="analysis-block"><h3>${escapeHtml(label)}</h3>${inner}</section>`;
  }

  function renderPdfAnalysis(data) {
    const a = data.analysis || {};
    const subject = data.subject || getSubject();
    els.pdfPageRefLabel.textContent =
      data.pageRefLabel || "PDF page numbers refer to pages in the uploaded file.";

    const fields =
      subject === "mathematics"
        ? [
            ["Title", a.title],
            ["Authors", a.authors],
            ["Year", a.year],
            ["Research question / problem", a.researchQuestion],
            ["Definitions & notation", a.definitionsNotation],
            ["Assumptions", a.assumptions],
            ["Main theorems / propositions", a.mainTheorems],
            ["Proof strategy", a.proofStrategy],
            ["Examples / counterexamples", a.examplesCounterexamples],
            ["Contributions", a.contributions],
            ["Limitations (explicit in paper)", a.limitations],
            ["Coverage", a.coverageNote],
          ]
        : [
            ["Title", a.title],
            ["Authors", a.authors],
            ["Year", a.year],
            ["Research question", a.researchQuestion],
            ["Main claim / findings", a.mainClaim],
            ["Evidence / examples", a.evidence],
            ["Analysis / method / argument", a.analysisMethod],
            ["Conclusions", a.conclusions],
            ["Limitations (explicit in paper)", a.limitations],
            ["Coverage", a.coverageNote],
          ];

    const parts = fields.map(([label, val]) => analysisBlock(label, val));

    if (Array.isArray(a.paperStatements) && a.paperStatements.length) {
      const items = a.paperStatements
        .map((st) => {
          const stmt = st.statement ? formatRichContent(String(st.statement)) : "Not identified";
          return `<li><strong>${escapeHtml(st.label || "Statement")}</strong> (PDF p. ${escapeHtml(st.pdfPages || "?")})<div class="analysis-block__content">${stmt}</div></li>`;
        })
        .join("");
      parts.push(`<section class="analysis-block"><h3>Paper statements (from PDF)</h3><ul>${items}</ul></section>`);
    }

    if (a.assistantNotes) {
      parts.push(analysisBlock("Assistant explanations (not the paper)", a.assistantNotes));
    }

    if (Array.isArray(a.pdfPageRefs) && a.pdfPageRefs.length) {
      const items = a.pdfPageRefs
        .map(
          (r) =>
            `<li><strong>${escapeHtml(r.topic || "Section")}</strong> — PDF pages ${escapeHtml(r.pages || "?")}. ${escapeHtml(r.note || "")}</li>`
        )
        .join("");
      parts.push(`<section class="analysis-block"><h3>PDF page references</h3><ul>${items}</ul></section>`);
    }

    if (Array.isArray(a.fieldsNotFound) && a.fieldsNotFound.length) {
      parts.push(`<p class="muted">Could not identify: ${escapeHtml(a.fieldsNotFound.join(", "))}</p>`);
    }

    els.pdfAnalysisBody.innerHTML = parts.join("");
    typesetMath(els.pdfAnalysisBody);
    els.pdfAnalysis.hidden = false;
  }

  function databaseLabel(db) {
    return PAPER_SOURCE_LABEL[db] || "Scopus";
  }

  function paperSourcesForMode(mode) {
    const configured = getPaperSources().filter(isPaperSourceReady);
    if (mode === "all") return configured;
    if (getPaperSources().includes(mode)) {
      return isPaperSourceReady(mode) ? [mode] : [];
    }
    return configured;
  }

  function buildPaperCard(p, index) {
    const li = document.createElement("li");
    li.className = "paper-card";
    const db = p.searchSource || "scopus";
    const titleHtml = p.link
      ? `<a class="paper-card__title" href="${escapeHtml(p.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.title || "Untitled")}</a>`
      : `<span class="paper-card__title">${escapeHtml(p.title || "Untitled")}</span>`;

    const meta = [];
    const dbLabel = db === "sep" ? "SEP (unofficial API)" : databaseLabel(db);
    meta.push(`<span class="paper-card__db">${escapeHtml(dbLabel)}</span>`);
    if (p.authors) meta.push(`<span><em>Authors</em> ${escapeHtml(p.authors)}</span>`);
    const pubLabel =
      p.publishedDate && p.searchSource === "arxiv"
        ? formatIsoDate(p.publishedDate)
        : p.year || (p.publishedDate ? formatIsoDate(p.publishedDate) : "");
    if (pubLabel) {
      const pubCaption = p.searchSource === "arxiv" ? "Published" : "Year";
      meta.push(`<span><em>${escapeHtml(pubCaption)}</em> ${escapeHtml(pubLabel)}</span>`);
    }
    if (p.updatedDate && p.searchSource === "sep") {
      meta.push(`<span><em>Updated</em> ${escapeHtml(formatIsoDate(p.updatedDate))}</span>`);
    }
    if (p.journal) meta.push(`<span><em>Source</em> ${escapeHtml(p.journal)}</span>`);
    if (p.doi) {
      const doiUrl = `https://doi.org/${encodeURIComponent(p.doi)}`;
      meta.push(
        `<span><em>DOI</em> <a href="${escapeHtml(doiUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.doi)}</a></span>`
      );
    }
    if (p.link && (p.searchSource === "arxiv" || p.searchSource === "sep")) {
      const linkLabel = p.searchSource === "arxiv" ? "arXiv page" : "Stanford entry";
      meta.push(
        `<span><em>Link</em> <a href="${escapeHtml(p.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkLabel)}</a></span>`
      );
    }
    if (p.openAccessPdf) {
      meta.push(
        `<span><em>PDF</em> <a href="${escapeHtml(p.openAccessPdf)}" target="_blank" rel="noopener noreferrer">PDF</a></span>`
      );
    } else if (!p.doi && p.link && p.searchSource !== "arxiv" && p.searchSource !== "sep") {
      meta.push(
        `<span><em>Link</em> <a href="${escapeHtml(p.link)}" target="_blank" rel="noopener noreferrer">View</a></span>`
      );
    }

    li.innerHTML = `
      ${titleHtml}
      <div class="paper-card__meta">${meta.join("")}</div>
      ${paperAbstractHtml(p)}
      <button type="button" class="btn btn--ghost btn--compact paper-card__save" data-index="${index}">Save paper</button>
    `;
    return li;
  }

  function renderPaperResults(papers) {
    els.paperResults.innerHTML = "";
    lastSearchResults = papers;
    if (!papers.length) {
      const li = document.createElement("li");
      li.className = "paper-results__empty";
      li.textContent = "No papers found for that keyword.";
      els.paperResults.appendChild(li);
      return;
    }
    papers.forEach((p, i) => els.paperResults.appendChild(buildPaperCard(p, i)));
  }

  async function fetchPaperSource(source, q) {
    const path = PAPER_SOURCE_PATH[source];
    if (!path) throw new Error(`Unknown database: ${source}`);
    const res = await apiFetch(`${path}?${new URLSearchParams({ q })}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const label = PAPER_SOURCE_LABEL[source] || source;
      throw new Error(data.error || `${label} search failed (HTTP ${res.status}).`);
    }
    const rows = (data.results || []).map((r) => ({ ...r, searchSource: source }));
    if (source === "arxiv" && data.cached) {
      rows._arxivCached = true;
    }
    return rows;
  }

  async function handlePaperSearch(e) {
    e.preventDefault();
    if (paperBusy) return;

    const q = els.paperQuery.value.trim();
    if (!q) {
      setPanelStatus(els.paperStatus, "Enter a keyword to search.", { error: true });
      return;
    }

    const mode = els.paperSource?.value || "all";
    const toSearch = paperSourcesForMode(mode);

    if (!toSearch.length) {
      setPanelStatus(
        els.paperStatus,
        mode === "all"
          ? "No paper databases are configured (.env)."
          : `${PAPER_SOURCE_LABEL[mode] || mode} is not configured (.env).`,
        { error: true }
      );
      return;
    }

    paperBusy = true;
    els.paperBtn.disabled = true;
    setPanelStatus(els.paperStatus, "Searching…");
    els.paperResults.innerHTML = "";

    try {
      const settled = await Promise.allSettled(toSearch.map((s) => fetchPaperSource(s, q)));
      const buckets = [];
      const failMsgs = [];
      settled.forEach((out, i) => {
        const src = toSearch[i];
        const label = PAPER_SOURCE_LABEL[src];
        if (out.status === "fulfilled") {
          buckets.push({ source: src, items: out.value });
        } else {
          const msg = out.reason instanceof Error ? out.reason.message : String(out.reason);
          failMsgs.push(`${label}: ${msg}`);
        }
      });
      const merged = buckets.flatMap((b) => b.items);
      renderPaperResults(merged);
      const parts = buckets.map((b) => `${PAPER_SOURCE_LABEL[b.source]} ${b.items.length}`);
      const arxivBucket = buckets.find((b) => b.source === "arxiv");
      const arxivCached = arxivBucket?.items?._arxivCached;
      let statusMsg =
        merged.length > 0
          ? `Showing ${merged.length} result(s)${parts.length ? ` (${parts.join(", ")})` : ""}.`
          : "No papers found for that keyword.";
      if (arxivCached) statusMsg += " arXiv results from server cache.";
      if (toSearch.includes("arxiv")) {
        statusMsg += " arXiv requests are queued (max one every 3 seconds).";
      }
      if (failMsgs.length) {
        statusMsg += ` ${failMsgs.join(" ")}`;
      }
      const sepFailed = failMsgs.some((m) => m.startsWith("SEP"));
      if (sepFailed && !serverHealth?.sep?.available) {
        statusMsg += " Use “Open SEP Search” below for the official Stanford site.";
      }
      if (els.arxivAttribution) {
        const showArxiv = merged.some((p) => p.searchSource === "arxiv") || toSearch.includes("arxiv");
        els.arxivAttribution.hidden = !showArxiv;
      }
      setPanelStatus(els.paperStatus, statusMsg, {
        error: failMsgs.length > 0 && merged.length === 0,
      });
    } catch (err) {
      setPanelStatus(els.paperStatus, err instanceof Error ? err.message : String(err), { error: true });
      els.paperResults.innerHTML = "";
    } finally {
      paperBusy = false;
      els.paperBtn.disabled = false;
    }
  }

  function trySavePaper(record) {
    const key = dedupeKey(record);
    if (savedPapers.some((p) => p.id === key)) {
      return { ok: false, reason: "duplicate" };
    }
    savedPapers.unshift({
      id: key,
      source: record.source,
      subject: record.subject || "",
      title: record.title || "",
      authors: record.authors || "",
      year: record.year || "",
      journal: record.journal || "",
      doi: record.doi || "",
      link: record.link || "",
      summary: record.summary || "",
      personalNotes: "",
      tags: "",
      savedAt: new Date().toISOString(),
      pdfFileName: record.pdfFileName || "",
    });
    saveSavedPapers();
    renderSavedList();
    return { ok: true };
  }

  function saveFromSearchResult(index) {
    const p = lastSearchResults[index];
    if (!p) return;
    const dbSource = getPaperSources().includes(p.searchSource) ? p.searchSource : "scopus";
    let summary = "";
    if (p.abstract) {
      const heading = p.searchSource === "sep" ? "Preamble" : "Abstract";
      summary = `**${heading}**\n\n${p.abstract}`;
    }
    const result = trySavePaper({
      source: dbSource,
      subject: getSubject(),
      title: p.title,
      authors: p.authors,
      year: p.year || (p.publishedDate ? String(p.publishedDate).slice(0, 4) : ""),
      journal: p.journal,
      doi: p.doi,
      link: p.link,
      s2PaperId: p.s2PaperId || "",
      openAlexId: p.openAlexId || "",
      arxivId: p.arxivId || "",
      sepId: p.sepId || "",
      summary,
    });
    if (result.ok) setPanelStatus(els.paperStatus, "Paper saved to Saved Papers.");
    else setPanelStatus(els.paperStatus, "This paper is already in Saved Papers.", { error: true });
  }

  function saveFromPdf() {
    if (!lastPdfAnalysis) return;
    const a = lastPdfAnalysis.analysis;
    const sub = lastPdfAnalysis.subject || getSubject();
    const result = trySavePaper({
      source: "pdf",
      subject: sub,
      title: (a.title && String(a.title)) || lastPdfAnalysis.filename,
      authors: a.authors ? String(a.authors) : "",
      year: a.year ? String(a.year) : "",
      journal: "",
      doi: "",
      link: "",
      summary: analysisToSummaryMarkdown(a, sub),
      pdfFileName: lastPdfAnalysis.filename,
    });
    if (result.ok) setPanelStatus(els.pdfStatus, "Analysis saved to Saved Papers.");
    else setPanelStatus(els.pdfStatus, "This paper is already saved.", { error: true });
  }

  function paperMatchesFilter(paper) {
    const filter = els.savedSubjectFilter?.value || "all";
    if (filter === "all") return true;
    if (filter === "unlabeled") return !paper.subject;
    return paper.subject === filter;
  }

  function renderSavedList() {
    els.savedList.innerHTML = "";
    const visible = savedPapers.filter(paperMatchesFilter);
    els.savedEmpty.hidden = visible.length > 0;
    if (visible.length === 0 && savedPapers.length > 0) {
      els.savedEmpty.textContent = "No papers match this subject filter.";
      els.savedEmpty.hidden = false;
    } else if (savedPapers.length === 0) {
      els.savedEmpty.textContent =
        "No saved papers yet. Save from Paper Search (Scopus, Semantic Scholar, OpenAlex, arXiv, …) or PDF analysis.";
    }

    for (const paper of visible) {
      const card = document.createElement("article");
      card.className = "saved-card";
      const sourceLabel =
        paper.source === "pdf"
          ? "PDF analysis"
          : PAPER_SOURCE_LABEL[paper.source] || "Scopus";
      const title = paper.title || "Untitled";
      const titleHtml = paper.link
        ? `<a href="${escapeHtml(paper.link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(title)}</a>`
        : escapeHtml(title);

      card.innerHTML = `
        <header class="saved-card__head">
          <h3 class="saved-card__title">${titleHtml}</h3>
          <span class="saved-card__badge">${escapeHtml(sourceLabel)}</span>
        </header>
        ${
          paper.subject
            ? `<p class="saved-card__subject">Subject: ${escapeHtml(subjectLabel(paper.subject))}</p>`
            : ""
        }
        <p class="saved-card__meta">
          ${paper.authors ? `<span>${escapeHtml(paper.authors)}</span>` : ""}
          ${paper.year ? `<span>${escapeHtml(paper.year)}</span>` : ""}
          ${paper.journal ? `<span>${escapeHtml(paper.journal)}</span>` : ""}
          ${paper.doi ? `<span>DOI ${escapeHtml(paper.doi)}</span>` : ""}
        </p>
        ${paper.pdfFileName ? `<p class="saved-card__file muted">Source file: ${escapeHtml(paper.pdfFileName)} (PDF not stored)</p>` : ""}
        <p class="saved-card__notice muted">No permanent copy of the PDF is kept — only notes and summary.</p>
        ${
          paper.summary
            ? `<details class="saved-card__summary"><summary>Summary</summary><div class="saved-card__summary-body"></div></details>`
            : ""
        }
        <label class="field">
          <span class="field__label">Personal notes</span>
          <textarea class="saved-card__notes" rows="3" data-id="${escapeHtml(paper.id)}">${escapeHtml(paper.personalNotes)}</textarea>
        </label>
        <label class="field">
          <span class="field__label">Tags (comma-separated)</span>
          <input type="text" class="saved-card__tags" data-id="${escapeHtml(paper.id)}" value="${escapeHtml(paper.tags)}" />
        </label>
        <button type="button" class="btn btn--ghost btn--danger saved-card__remove" data-id="${escapeHtml(paper.id)}">Remove</button>
      `;
      if (paper.summary) {
        const body = card.querySelector(".saved-card__summary-body");
        body.innerHTML = formatRichContent(paper.summary);
        typesetMath(body);
      }
      els.savedList.appendChild(card);
    }
  }

  function onSavedNotesChange(e) {
    const t = e.target;
    if (!t.classList.contains("saved-card__notes") && !t.classList.contains("saved-card__tags")) return;
    const id = t.getAttribute("data-id");
    const paper = savedPapers.find((p) => p.id === id);
    if (!paper) return;
    if (t.classList.contains("saved-card__notes")) paper.personalNotes = t.value;
    else paper.tags = t.value;
    saveSavedPapers();
  }

  function removeSaved(id) {
    savedPapers = savedPapers.filter((p) => p.id !== id);
    saveSavedPapers();
    renderSavedList();
  }

  async function analyzePdf() {
    if (pdfBusy) return;
    const file = els.pdfFile.files?.[0];
    if (!file) {
      setPanelStatus(els.pdfStatus, "Choose a PDF file first.", { error: true });
      return;
    }
    if (!serverHealth?.openai) {
      setPanelStatus(els.pdfStatus, "OpenAI is not available on the server.", { error: true });
      return;
    }

    const maxMb = serverHealth.maxPdfMb || 15;
    if (file.size > maxMb * 1024 * 1024) {
      setPanelStatus(els.pdfStatus, `File is too large. Maximum size is ${maxMb} MB.`, { error: true });
      return;
    }

    pdfBusy = true;
    els.pdfAnalyzeBtn.disabled = true;
    els.pdfAnalysis.hidden = true;
    setPanelStatus(els.pdfStatus, "Uploading and analyzing PDF with OpenAI… This may take a minute.");

    const form = new FormData();
    form.append("pdf", file, file.name);
    form.append("subject", getSubject());

    try {
      const res = await apiFetch("/api/pdf/analyze", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Analysis failed (HTTP ${res.status}).`);

      lastPdfAnalysis = {
        filename: data.filename || file.name,
        analysis: data.analysis,
        subject: data.subject || getSubject(),
      };
      renderPdfAnalysis(data);
      setPanelStatus(els.pdfStatus, "Analysis complete.");
    } catch (err) {
      lastPdfAnalysis = null;
      setPanelStatus(els.pdfStatus, err instanceof Error ? err.message : String(err), { error: true });
    } finally {
      pdfBusy = false;
      els.pdfAnalyzeBtn.disabled = !els.pdfFile.files?.length;
    }
  }

  function onPdfFileChange() {
    const file = els.pdfFile.files?.[0];
    if (file) {
      els.pdfFilename.textContent = file.name;
      els.pdfAnalyzeBtn.disabled = false;
    } else {
      els.pdfFilename.textContent = "No file selected";
      els.pdfAnalyzeBtn.disabled = true;
    }
    lastPdfAnalysis = null;
    els.pdfAnalysis.hidden = true;
    setPanelStatus(els.pdfStatus, "");
  }

  function restoreHistoryToDom() {
    const welcome = els.messages.querySelector(".welcome");
    for (const msg of history) {
      appendMessage(msg.role, msg.content, { skipHistory: true });
    }
    if (history.length && welcome) welcome.remove();
    typesetMath(els.messages);
  }

  function exportChat() {
    const lines = [
      "# LingPhil Research Chat Export",
      "",
      `Date: ${new Date().toISOString()}`,
      `Subject: ${getSubject()}`,
      "",
    ];
    if (els.topic.value.trim()) {
      lines.push("## Research notes", els.topic.value.trim(), "");
    }
    for (const m of history) {
      lines.push(`### ${m.role === "user" ? "You" : "Assistant"}`, "", m.content, "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lingphil-chat-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function clearChat() {
    if (!confirm("Clear the entire conversation?")) return;
    history = [];
    saveMessages();
    els.messages.innerHTML = "";
    const welcome = document.createElement("article");
    welcome.className = "message message--assistant welcome";
    welcome.innerHTML = `
      <div class="message__avatar" aria-hidden="true">φ</div>
      <div class="message__bubble"><p>Chat cleared. Ask a new question whenever you are ready.</p></div>
    `;
    els.messages.appendChild(welcome);
  }

  function autosizeInput() {
    els.input.style.height = "auto";
    els.input.style.height = `${Math.min(els.input.scrollHeight, 160)}px`;
  }

  els.navBtns.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.getAttribute("data-tab") || "chat"));
  });

  els.composer.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.input.value;
    els.input.value = "";
    autosizeInput();
    handleSend(text);
  });

  els.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      els.composer.requestSubmit();
    }
  });
  els.input.addEventListener("input", autosizeInput);

  document.querySelectorAll(".prompt-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchTab("chat");
      els.input.value = btn.getAttribute("data-prompt") || "";
      els.input.focus();
      autosizeInput();
    });
  });

  els.subjectSelect.addEventListener("change", () => {
    localStorage.setItem(STORAGE.subject, getSubject());
    updatePromptVisibility();
  });

  els.savedSubjectFilter.addEventListener("change", renderSavedList);

  els.topic.addEventListener("change", () => localStorage.setItem(STORAGE.topic, els.topic.value));
  els.topic.addEventListener("blur", () => localStorage.setItem(STORAGE.topic, els.topic.value));

  els.exportBtn.addEventListener("click", exportChat);
  els.clearBtn.addEventListener("click", clearChat);
  els.paperForm.addEventListener("submit", handlePaperSearch);
  els.paperQuery?.addEventListener("input", updateSepOpenSearchLink);

  els.paperResults.addEventListener("click", (e) => {
    const btn = e.target.closest(".paper-card__save");
    if (!btn) return;
    saveFromSearchResult(Number(btn.getAttribute("data-index")));
  });

  els.pdfFile.addEventListener("change", onPdfFileChange);
  els.pdfAnalyzeBtn.addEventListener("click", analyzePdf);
  els.pdfSaveBtn.addEventListener("click", saveFromPdf);

  els.savedList.addEventListener("input", onSavedNotesChange);
  els.savedList.addEventListener("click", (e) => {
    const btn = e.target.closest(".saved-card__remove");
    if (btn) removeSaved(btn.getAttribute("data-id"));
  });

  function showConnectionHelp() {
    if (window.location.protocol !== "file:") return;
    appendMessage(
      "assistant",
      "**Wrong way to open the app**\n\nYou opened `index.html` as a file. Chat and search will not work.\n\n1. In a terminal: `cd` to your Chatbot folder and run `npm start`\n2. In the browser open **http://localhost:3000** (not the file path)."
    );
    els.statusText.textContent = "Use http://localhost:3000 — not index.html as a file";
  }

  loadState();
  restoreHistoryToDom();
  renderSavedList();
  fetchHealth().then(showConnectionHelp);
})();