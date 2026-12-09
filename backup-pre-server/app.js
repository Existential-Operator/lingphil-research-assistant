(function () {
  "use strict";

  const STORAGE = {
    messages: "researchChat_messages",
    topic: "researchChat_topic",
    api: "researchChat_api",
  };

  const DEFAULT_API = {
    base: "https://api.openai.com/v1",
    key: "",
    model: "gpt-4o-mini",
  };

  const SYSTEM_PROMPT = `You are LingPhil Research Chat, an academic assistant for linguistics and philosophical studies (graduate level).
Linguistics: phonology, morphology, syntax, semantics, pragmatics, historical linguistics, sociolinguistics, psycholinguistics, typology, fieldwork, corpora, formal and functional frameworks.
Philosophy: philosophy of language, logic, epistemology, metaphysics, mind, ethics, political philosophy, aesthetics, and history of philosophy (ancient to contemporary).
Help with: research questions, argument reconstruction, objection–reply structure, literature and canon navigation, theory choice, methods (armchair, corpus, experiment, formal semantics, surveys), paper outlines, and academic prose.
Always respond in clear English unless the user explicitly asks for another language.
Distinguish descriptive claims from normative ones; flag undefended premises. Use markdown tables and numbered lists when helpful.
When a research notes block is provided, treat it as fixed background context.`;

  const els = {
    messages: document.getElementById("messages"),
    composer: document.getElementById("composer"),
    input: document.getElementById("user-input"),
    send: document.getElementById("btn-send"),
    topic: document.getElementById("research-topic"),
    status: document.getElementById("api-status"),
    statusText: document.getElementById("api-status-text"),
    settingsBtn: document.getElementById("btn-settings"),
    settingsDialog: document.getElementById("settings-dialog"),
    settingsForm: document.getElementById("settings-form"),
    settingsClose: document.getElementById("settings-close"),
    settingsCancel: document.getElementById("settings-cancel"),
    apiBase: document.getElementById("api-base"),
    apiKey: document.getElementById("api-key"),
    apiModel: document.getElementById("api-model"),
    exportBtn: document.getElementById("btn-export"),
    clearBtn: document.getElementById("btn-clear"),
  };

  /** @type {{ role: 'user'|'assistant', content: string }[]} */
  let history = [];
  let apiConfig = { ...DEFAULT_API };
  let busy = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE.messages);
      if (raw) history = JSON.parse(raw);
    } catch {
      history = [];
    }
    els.topic.value = localStorage.getItem(STORAGE.topic) || "";
    try {
      const api = localStorage.getItem(STORAGE.api);
      if (api) apiConfig = { ...DEFAULT_API, ...JSON.parse(api) };
    } catch {
      apiConfig = { ...DEFAULT_API };
    }
  }

  function saveMessages() {
    localStorage.setItem(STORAGE.messages, JSON.stringify(history));
  }

  function saveApi() {
    localStorage.setItem(STORAGE.api, JSON.stringify(apiConfig));
  }

  function hasApi() {
    return Boolean(apiConfig.key && apiConfig.key.trim());
  }

  function updateStatus() {
    if (hasApi()) {
      els.status.classList.add("status--online");
      els.statusText.textContent = `LLM connected · ${apiConfig.model}`;
    } else {
      els.status.classList.remove("status--online");
      els.statusText.textContent = "Offline guide mode";
    }
  }

  function escapeHtml(text) {
    const d = document.createElement("div");
    d.textContent = text;
    return d.innerHTML;
  }

  function formatAssistantHtml(text) {
    let s = escapeHtml(text);
    s = s.replace(/^### (.+)$/gm, '<p class="msg-h2">$1</p>');
    s = s.replace(/^## (.+)$/gm, '<p class="msg-h2">$1</p>');
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/```([\s\S]*?)```/g, "<pre><code>$1</code></pre>");
    const lines = s.split("\n");
    const out = [];
    let inList = false;
    for (const line of lines) {
      const m = line.match(/^- (.+)$/);
      if (m) {
        if (!inList) {
          out.push("<ul>");
          inList = true;
        }
        out.push(`<li>${m[1]}</li>`);
      } else {
        if (inList) {
          out.push("</ul>");
          inList = false;
        }
        if (line.trim() && !line.startsWith("<")) {
          out.push(`<p>${line}</p>`);
        } else if (line.trim()) {
          out.push(line);
        }
      }
    }
    if (inList) out.push("</ul>");
    return out.join("\n");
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
      <div class="message__bubble">${
        role === "assistant" ? formatAssistantHtml(content) : `<p>${escapeHtml(content)}</p>`
      }</div>
    `;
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

  function researchContext() {
    const t = els.topic.value.trim();
    return t ? `\n\n[Research notes]\n${t}` : "";
  }

  function offlineReply(userText) {
    const topic = els.topic.value.trim() || "(add your topic in the sidebar Research notes)";

    if (/literature|sources|bibliography|reading|keyword|philpapers|corpus/i.test(userText)) {
      return `## Literature & sources (offline)

**Your topic:** ${topic}

**Linguistics**
- Databases: LINGUIST List, MLA International Bibliography, Google Scholar, Web of Science, publisher sites (e.g. De Gruyter, Cambridge).
- Reference works: *Language*, *Linguistic Inquiry*, *Journal of Linguistics*; handbooks (Oxford/Cambridge/Wiley) for your subfield.
- Search tip: pair **phenomenon + framework** (e.g. "evidentiality" AND "epistemic modality") and add **language/genre** if relevant.

**Philosophy**
- Databases: PhilPapers, Philosopher's Index, JSTOR, Stanford Encyclopedia of Philosophy (SEP) for orientation.
- Search tip: use **standard labels** (e.g. "sense and reference", "externalism", "Gettier") plus your specific twist.

**Next steps**
1. Skim one SEP or handbook entry for a structured reading list.
2. Snowball from the last 5 years + one "classic" anchor paper.
3. Keep a one-line note per source: thesis, method, your verdict.

Add an **API key** for a tailored reading list and search strings for "${topic}".`;
    }

    if (/argument|objection|reply|thesis|premise|map/i.test(userText)) {
      return `## Argument map template

**Topic:** ${topic}

1. **Thesis** — one sentence, debatable and precise.
2. **Key premises** — numbered; each should be plausible on its own or explicitly defended.
3. **Clarifications** — define technical terms (e.g. *reference*, *implicature*, *a priori*).
4. **Anticipated objections** — charity: state the strongest version.
5. **Replies** — new premises, distinctions, or limits on scope.
6. **Residual cost** — what you still owe the reader (empirical data? intuition pumps? formal proof?).

For **linguistics**: separate *grammaticality/descriptive* claims from *theoretical* ones.
For **philosophy**: separate *conceptual* from *empirical* premises.

Use **API settings** for a draft map from your pasted text or claim.`;
    }

    if (/syntax|semantics|pragmatics|phonology|morphology|corpus|fieldwork|typology/i.test(userText)) {
      return `## Linguistics project checklist

**Topic:** ${topic}

- **Phenomenon**: What data pattern are you explaining? (examples with glosses if not English)
- **Framework**: e.g. minimalism, HPSG, Construction Grammar, formal semantics, Labov-style variation
- **Data source**: corpus, elicitation, experiment, existing grammars
- **Predictions**: What follows if your analysis is right?
- **Alternatives**: At least one rival analysis and why yours wins on *simplicity, coverage, or empirical fit*
- **Writing**: Introduction = puzzle + preview; Analysis = structured examples; Conclusion = open problems

Enable the LLM for paradigm-specific advice (e.g. feature checking, compositional semantics, implicature scales).`;
    }

    if (/epistemology|metaphysics|ethics|logic|philosophy of mind|philosophy of language|normative|modal/i.test(userText)) {
      return `## Philosophy paper checklist

**Topic:** ${topic}

- **Question**: Is it conceptual, normative, or partly empirical?
- **Thesis**: Stated early; avoid merely summarizing others.
- **Dialectic**: Exegesis → your positive view → objections → replies.
- **Distinctions**: Name them (e.g. de re / de dicto, type–token, reasons–causes).
- **Textual care**: Primary sources quoted sparingly but accurately; secondary sources for scholarship.
- **Scope**: What you are *not* arguing saves space and prevents straw men.

Typical structure: Introduction (1–2 pages) → Body (exposition + argument) → Objections → Conclusion.

Use the LLM for reconstruction of a passage or tightening a objection–reply pair.`;
    }

    if (/outline|structure|abstract|introduction|section/i.test(userText)) {
      return `## Paper outlines

**Topic:** ${topic}

**Empirical / linguistic article**
1. Introduction — puzzle, preview, contribution
2. Background — minimal literature
3. Data / phenomena
4. Analysis
5. Extensions, alternatives, predictions
6. Conclusion

**Philosophy article**
1. Introduction — problem, thesis roadmap
2. Stage-setting / exegesis (if historical or interpretive)
3. Main argument (numbered premises encouraged)
4. Objections and replies
5. Conclusion — significance and limits

Allocate word count so the **main argument or analysis** gets the largest share.`;
    }

    if (/writing|edit|proofread|polish|style|paragraph|draft/i.test(userText)) {
      return `## Academic prose (linguistics & philosophy)

- One main claim per paragraph; first sentence = topic claim.
- Mark undefined jargon on first use; philosophy: stipulate if non-standard.
- Linguistics: interlinear glosses (Leipzig rules); philosophy: formalize only when it earns clarity.
- Cite where you report others' views, data, or contested definitions — flag gaps as [?].
- Avoid "clearly", "obviously"; use "plausibly", "arguably", or give a reason.
- Passive vs active: follow your target venue; clarity beats dogma.

Paste a draft in **API mode** for sentence-level edits and citation flags.`;
    }

    if (/research question|rq\b|question/i.test(userText)) {
      return `## Sharpening research questions

**Topic:** ${topic}

Good RQs are **narrow**, **answerable**, and **field-shaped**:

- *Linguistics*: "What conditions the distribution of X in language Y?" / "Does framework Z capture W without ad hoc devices?"
- *Philosophy*: "Does argument A for thesis T survive objection B?" / "How should we reconcile theories U and V about concept C?"

Try formulating:
1. One **descriptive** question (what is the case?)
2. One **explanatory** or **evaluative** question (why? / should we accept T?)

Avoid vague "role of" or "impact of" without specifying mechanism or standard of success.

Connect an API key for RQs customized to your notes.`;
    }

    return `## LingPhil Chat (offline mode)

I can only offer **templates and checklists** until you add an API key.

**Your notes:** ${topic}

Try prompts containing:
- \`literature\`, \`sources\` — reading lists & databases
- \`argument\`, \`objection\` — dialectical structure
- \`syntax\`, \`semantics\`, \`epistemology\`, etc. — field checklists
- \`outline\`, \`writing\` — structure and prose

Open **API settings** and save an OpenAI-compatible key for full conversational help.

---
_You wrote:_ ${userText.slice(0, 200)}${userText.length > 200 ? "…" : ""}`;
  }

  async function callLLM(userText) {
    const base = (apiConfig.base || DEFAULT_API.base).replace(/\/$/, "");
    const messages = [
      { role: "system", content: SYSTEM_PROMPT + researchContext() },
      ...history.slice(-20).map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiConfig.key.trim()}`,
      },
      body: JSON.stringify({
        model: apiConfig.model || DEFAULT_API.model,
        messages,
        temperature: 0.6,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`API ${res.status}: ${errText.slice(0, 280)}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty response from API.");
    return content.trim();
  }

  async function handleSend(text) {
    const userText = text.trim();
    if (!userText || busy) return;

    busy = true;
    els.send.disabled = true;
    appendMessage("user", userText);
    showTyping();

    try {
      let reply;
      if (hasApi()) {
        reply = await callLLM(userText);
      } else {
        await new Promise((r) => setTimeout(r, 400));
        reply = offlineReply(userText);
      }
      hideTyping();
      appendMessage("assistant", reply);
    } catch (err) {
      hideTyping();
      appendMessage(
        "assistant",
        `**Error**: ${err.message}\n\nCheck API URL, key, and model — or continue in offline guide mode without a key.`
      );
    } finally {
      busy = false;
      els.send.disabled = false;
    }
  }

  function restoreHistoryToDom() {
    const welcome = els.messages.querySelector(".welcome");
    for (const msg of history) {
      appendMessage(msg.role, msg.content, { skipHistory: true });
    }
    if (history.length && welcome) welcome.remove();
  }

  function exportChat() {
    const lines = ["# LingPhil Research Chat Export", "", `Date: ${new Date().toISOString()}`, ""];
    if (els.topic.value.trim()) {
      lines.push("## Research notes", els.topic.value.trim(), "");
    }
    for (const m of history) {
      const label = m.role === "user" ? "You" : "Assistant";
      lines.push(`### ${label}`, "", m.content, "");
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
      const prompt = btn.getAttribute("data-prompt") || "";
      els.input.value = prompt;
      els.input.focus();
      autosizeInput();
    });
  });

  els.topic.addEventListener("change", () => {
    localStorage.setItem(STORAGE.topic, els.topic.value);
  });
  els.topic.addEventListener("blur", () => {
    localStorage.setItem(STORAGE.topic, els.topic.value);
  });

  function openSettings() {
    els.apiBase.value = apiConfig.base || DEFAULT_API.base;
    els.apiKey.value = apiConfig.key || "";
    els.apiModel.value = apiConfig.model || DEFAULT_API.model;
    els.settingsDialog.showModal();
  }

  els.settingsBtn.addEventListener("click", openSettings);
  els.settingsClose.addEventListener("click", () => els.settingsDialog.close());
  els.settingsCancel.addEventListener("click", () => els.settingsDialog.close());

  els.settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    apiConfig = {
      base: els.apiBase.value.trim() || DEFAULT_API.base,
      key: els.apiKey.value.trim(),
      model: els.apiModel.value.trim() || DEFAULT_API.model,
    };
    saveApi();
    updateStatus();
    els.settingsDialog.close();
  });

  els.exportBtn.addEventListener("click", exportChat);
  els.clearBtn.addEventListener("click", clearChat);

  loadState();
  updateStatus();
  restoreHistoryToDom();
})();