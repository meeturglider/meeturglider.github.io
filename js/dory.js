/**
 * Dory — Hari's slightly forgetful little portfolio fish.
 *
 * Retrieval: BM25-flavoured TF-IDF over data/dory-knowledge.json.
 * Generation: GPT-OSS 120B on Groq, called through the hari-tracker worker's
 * /chat proxy. The browser sends only the question and the ids of the
 * retrieved passages; the worker holds the API key, the prompt and the
 * limits. Any failure degrades gracefully to showing the retrieved
 * passages verbatim — Dory never goes dead.
 */

import { el, loadJSON } from "./dom.js";

/* ------------------------------------------------------------------ */
/* Configuration                                                       */
/* ------------------------------------------------------------------ */

const CONFIG = {
    // For local testing against `wrangler dev` run:
    // localStorage.setItem("doryEndpoint", "http://localhost:8787/chat")
    endpoint:
        (typeof localStorage !== "undefined" && localStorage.getItem("doryEndpoint")) ||
        "https://hari-tracker.pnharisankar.workers.dev/chat",
    timeoutMs: 15000,
    topK: 4,
    maxQuestionsPerSession: 8,
    minSendGapMs: 1500,
    maxInputChars: 280
};

const GREETING = "Hi there! I'm Dory, Hari's assistant fish. I may forget things, but whatever I remember about him — his work, his skills, his journey — just ask!";

const THANKS_REPLY = "Aw, thank you! 🐟 I hope I was helpful to you — that's exactly why this forgetful fish exists. Ask me anything else about Hari, or tap the ✎ button to leave him a note!";

const BYE_REPLY = "Thank you! 🐟 I'll take a rest for now. Bye for now — feel free to tap me back if you need any more information about Hari!";

/* Politesse / farewell intents answered with canned replies instead of retrieval.
   "bye" is checked first so a mixed 'thank you, bye' lands on the farewell. */
const INTENT_PATTERNS = [
    { key: "bye", re: /\b(?:bye|goodbye|good\s?bye|see\s?ya|see\s?you|good\s?night|see\s?u)\b/i },
    { key: "thanks", re: /\b(?:ty|thx|thank\s?you|thanks|thank|appreciate)\b/i }
];

const INTENT_REPLIES = {
    bye: BYE_REPLY,
    thanks: THANKS_REPLY
};

function classifyIntent(text) {
    const q = text.toLowerCase();
    for (const { key, re } of INTENT_PATTERNS) {
        if (re.test(q)) return key;
    }
    return null;
}

/* Intro bubble cycle: appear, hold, vanish, repeat until the chat is opened */
const HINT_FIRST_DELAY = 3000;
const HINT_INTERVAL_MS = 120000;
const HINT_HOLD_MS = 8000;

const STOP_WORDS = new Set([
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "to", "of", "in",
    "on", "at", "for", "with", "and", "or", "does", "do", "did", "what", "who",
    "when", "where", "which", "how", "why", "his", "he", "him", "it", "this",
    "that", "tell", "me", "about", "can", "you", "your", "i", "we", "my", "s",
    /* His own name is in nearly every passage — zero signal, pure noise */
    "hari", "harisankar", "he's", "hello", "hi", "hey"
]);

/* ------------------------------------------------------------------ */
/* Retrieval                                                           */
/* ------------------------------------------------------------------ */

let index = null;

function tokenize(text) {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function buildIndex(chunks) {
    const docs = chunks.map((chunk) => ({
        chunk,
        tagSet: new Set(chunk.tags),
        tokens: tokenize(`${chunk.tags.join(" ")} ${chunk.tags.join(" ")} ${chunk.text}`)
    }));

    const df = new Map();
    for (const doc of docs) {
        for (const term of new Set(doc.tokens)) {
            df.set(term, (df.get(term) || 0) + 1);
        }
    }

    const idf = new Map();
    const n = docs.length;
    for (const [term, count] of df) {
        idf.set(term, Math.log(1 + n / count));
    }

    return { docs, idf };
}

/* Broad context for questions keyword retrieval can't place. */
const DEFAULT_CHUNK_IDS = ["summary", "achievements", "why-hire"];

function defaultChunks() {
    if (!index) return [];
    return DEFAULT_CHUNK_IDS
        .map((id) => index.docs.find((d) => d.chunk.id === id))
        .filter(Boolean)
        .map((d) => d.chunk);
}

function retrieve(query, k = CONFIG.topK) {
    if (!index) return [];

    const terms = tokenize(query);
    if (!terms.length) return [];

    const scored = [];

    for (const doc of index.docs) {
        let score = 0;

        for (const raw of terms) {
            /* singular/plural: "projects" should meet tag "project" */
            const variants = (raw.length > 3 && raw.endsWith("s"))
                ? [raw, raw.slice(0, -1)]
                : [raw];

            let termScore = 0;
            for (const term of variants) {
                const tf = doc.tokens.filter((t) => t === term).length;
                if (!tf) continue;

                const idf = index.idf.get(term) || Math.log(1 + index.docs.length);
                /* an exact tag hit is a deliberate label, not prose luck — trust it */
                const boost = doc.tagSet.has(term) ? 3 : 1;
                termScore = Math.max(termScore, boost * idf * (tf / (tf + 1.2)));
            }
            score += termScore;
        }

        if (score > 0) {
            score /= Math.sqrt(doc.tokens.length);
            scored.push({ score, doc });
        }
    }

    return scored
        .sort((a, b) => b.score - a.score)
        .filter((s, i) => i === 0 || s.score >= Math.max(0.12, scored[0].score * 0.4))
        .slice(0, k)
        .map((s) => s.doc.chunk);
}

/* ------------------------------------------------------------------ */
/* Answer via the worker proxy                                         */
/* ------------------------------------------------------------------ */

async function askDory(question, chunks) {
    const response = await fetch(CONFIG.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, ids: chunks.map((c) => c.id) }),
        signal: AbortSignal.timeout(CONFIG.timeoutMs)
    });

    if (!response.ok) {
        throw new Error(`Dory proxy ${response.status}`);
    }

    const data = await response.json();
    const text = data.answer?.trim();

    if (!text) throw new Error("Empty answer");
    return text;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

/** Escape HTML, then re-introduce **bold** and line breaks. */
function fmt(text) {
    const escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    return escaped
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/\n/g, "<br>");
}

function addMessage(log, role, html) {
    const msg = el("div", { class: `msg ${role}` });
    msg.innerHTML = `<span class="msg-text">${html}</span>`;
    log.append(msg);
    log.scrollTop = log.scrollHeight;
    return msg;
}

function addTyping(log) {
    const typing = el("div", { class: "msg dory typing", "aria-label": "Dory is thinking" },
        el("span", { class: "dots", "aria-hidden": "true" },
            [el("i"), el("i"), el("i")]));
    log.append(typing);
    log.scrollTop = log.scrollHeight;
    return typing;
}

function fallbackAnswer(log, question, chunks) {
    if (!chunks.length) {
        addMessage(log, "dory",
            "I forgot that one completely! Try asking about Hari's work, certifications or journey — or email <b>pnharisankar@outlook.com</b>.");
        return;
    }

    /* A little variety so repeated fallbacks don't feel canned */
    const intros = [
        `Here's what I keep about <i>\u{201C}${fmt(question)}\u{201D}</i>:`,
        `Oh, I know this one! About <i>\u{201C}${fmt(question)}\u{201D}</i>:`,
        `From Hari's book of facts — <i>\u{201C}${fmt(question)}\u{201D}</i>:`,
        `Let me check my notes on <i>\u{201C}${fmt(question)}\u{201D}</i>…`
    ];
    const intro = intros[Math.floor(Math.random() * intros.length)];

    const lines = chunks.slice(0, 3).map((c) => {
        const label = c.id
            .replace(/-/g, " ")
            .replace(/\b\w/g, (m) => m.toUpperCase());
        const text = fmt(c.text.replace(/\s*Status:\s*[^.]*\.?\s*$/i, ""));
        return `<b>${label}</b> — ${text}`;
    });

    addMessage(log, "dory", `${intro}<br><br>${lines.join("<br><br>")}`);
}

/* ------------------------------------------------------------------ */
/* Intro bubble                                                        */
/* ------------------------------------------------------------------ */

function showHint() {
    const hint = document.getElementById("doryHint");
    if (!hint) return;
    hint.hidden = false;
    requestAnimationFrame(() => hint.classList.add("show"));
}

function hideHint() {
    const hint = document.getElementById("doryHint");
    if (!hint || hint.hidden) return;
    hint.classList.remove("show");
    setTimeout(() => { hint.hidden = true; }, 200);
}

/* ------------------------------------------------------------------ */
/* Chat controller                                                     */
/* ------------------------------------------------------------------ */

export function initDory() {

    const launcher = document.getElementById("doryLauncher");
    const chat = document.getElementById("doryChat");
    const closeBtn = document.getElementById("doryClose");
    const form = document.getElementById("doryForm");
    const input = document.getElementById("doryInput");
    const log = document.getElementById("doryLog");
    const noteBtn = document.getElementById("doryNote");
    const noteCard = document.getElementById("doryNoteCard");
    const noteName = document.getElementById("noteName");
    const noteCompany = document.getElementById("noteCompany");
    const noteText = document.getElementById("noteText");
    const noteCancel = document.getElementById("noteCancel");

    if (!chat || !form || !input || !log) return;

    let lastFocus = null;
    let greeted = false;
    let sendCount = 0;
    let lastSendAt = 0;
    let busy = false;
    let byeFadeTimer = null;
    let fading = false;
    let hintTimer = null;
    let hintStopped = false;

    loadJSON("data/dory-knowledge.json")
        .then((data) => { index = buildIndex(data.chunks || []); })
        .catch((error) => console.error("Dory knowledge:", error));

    function stopHint() {
        hintStopped = true;
        if (hintTimer) { clearTimeout(hintTimer); hintTimer = null; }
        hideHint();
    }

    function hintCycle() {
        if (hintStopped) return;
        showHint();
        setTimeout(hideHint, HINT_HOLD_MS);
        hintTimer = setTimeout(hintCycle, HINT_INTERVAL_MS);
    }

    function startHintLoop() {
        hintTimer = setTimeout(hintCycle, HINT_FIRST_DELAY);
    }

    function greet() {
        if (greeted) return;
        greeted = true;
        addMessage(log, "dory", GREETING);
    }

    function open() {
        lastFocus = document.activeElement;
        stopHint();
        greet();
        fading = false;
        chat.classList.remove("fading");
        chat.showModal();
        input.focus();
    }

    launcher?.addEventListener("click", open);
    closeBtn?.addEventListener("click", () => chat.close());

    noteBtn?.addEventListener("click", toggleNote);

    /* Header "Leave a note" button: open Dory with the note form showing. */
    document.getElementById("headerNote")?.addEventListener("click", () => {
        if (!chat.open) open();
        if (noteCard) {
            noteCard.hidden = false;
            noteText?.focus();
        }
    });

    if (noteCancel) noteCancel.addEventListener("click", () => { hideNote(); });

    if (noteCard) {
        noteCard.addEventListener("submit", async (event) => {
            event.preventDefault();
            const name = noteName.value.trim();
            const note = noteText.value.trim();
            if (!name) { noteName.value = ""; noteName.focus(); return; }
            if (!note) { noteText.focus(); return; }

            const sent = window.__tracker
                ? await window.__tracker.postNote({
                    name: name,
                    company: noteCompany.value.trim() || null,
                    note: note
                })
                : false;

            if (sent) {
                hideNote();
                noteName.value = "";
                noteCompany.value = "";
                noteText.value = "";
                addMessage(log, "dory", "Thanks! Hari reads every note 💙");
                scheduleChatFade();
            } else {
                addMessage(log, "dory", "Heads up — your note didn't reach Hari. You can try again in a moment.");
            }
        });
    }

    function toggleNote() {
        if (!noteCard) return;
        if (noteCard.hidden) {
            noteCard.hidden = false;
            noteText?.focus();
        } else {
            hideNote();
        }
    }

    function hideNote() {
        if (noteCard) noteCard.hidden = true;
    }

    chat.addEventListener("click", (event) => {
        if (event.target === chat) chat.close();
    });

    chat.addEventListener("close", () => {
        input.value = "";
        hideNote();
        lastFocus?.focus?.();
    });

    /* Slow dissolve of the whole chat panel, then close it. */
    function closeChatSmoothly() {
        if (fading) return;
        fading = true;
        byeFadeTimer = null;
        chat.classList.add("fading");
        setTimeout(() => {
            chat.classList.remove("fading");
            fading = false;
            if (chat.open) chat.close();
        }, 950);
    }

    /* Wait a beat so the reply is readable, then dissolve the chat.
       A follow-up message (handleSend) cancels the pending timer. */
    function scheduleChatFade() {
        if (byeFadeTimer) clearTimeout(byeFadeTimer);
        byeFadeTimer = setTimeout(closeChatSmoothly, 2200);
    }

    async function handleSend(event) {

        event.preventDefault();

        const question = input.value.trim().slice(0, CONFIG.maxInputChars);
        if (!question || busy || fading) return;

        /* A new message inside the goodbye window cancels the farewell fade. */
        if (byeFadeTimer) {
            clearTimeout(byeFadeTimer);
            byeFadeTimer = null;
        }

        const now = Date.now();
        if (sendCount >= CONFIG.maxQuestionsPerSession) {
            addMessage(log, "dory",
                "I've answered all my little fins can manage this session 🐟 Try again later, or email <b>pnharisankar@outlook.com</b> directly.");
            return;
        }
        if (now - lastSendAt < CONFIG.minSendGapMs) return;

        busy = true;
        sendCount += 1;
        lastSendAt = now;
        input.value = "";

        addMessage(log, "user", fmt(question));
        const typing = addTyping(log);
        chat.classList.add("is-thinking");

        function replyCanned(reply, afterReply) {
            setTimeout(() => {
                typing.remove();
                chat.classList.remove("is-thinking");
                addMessage(log, "dory", reply);
                busy = false;
                input.focus();
                if (afterReply) afterReply();
            }, 500);
        }

        /* Politeness / farewell intents get a canned reply. */
        const intent = classifyIntent(question);
        if (intent && INTENT_REPLIES[intent]) {
            const afterReply = intent === "bye"
                ? scheduleChatFade
                : null;
            replyCanned(INTENT_REPLIES[intent], afterReply);
            return;
        }

        /* Pure small-talk / stop-word queries get a canned hello. */
        if (!tokenize(question).length) {
            replyCanned("I'm <b>Dory</b> \u{1F420} — a little forgetful, so I stick to Hari's facts! Ask me about his work, certifications, projects or journey.");
            return;
        }

        const chunks = retrieve(question);
        let answer = null;

        /* Keyword retrieval misses paraphrases ("biggest achievement"), so a
           real question with no hits still reaches the model with a broad
           default context; the prompt makes it say "don't know" if that
           isn't enough. The offline fallback keeps the strict hits only. */
        const context = chunks.length ? chunks : defaultChunks();

        if (context.length) {
            try {
                answer = await askDory(question, context);
            } catch (error) {
                console.error("Dory:", error);
            }
        }

        typing.remove();
        chat.classList.remove("is-thinking");

        if (answer) {
            addMessage(log, "dory", fmt(answer));
        } else {
            fallbackAnswer(log, question, chunks);
        }

        busy = false;
        input.focus();
    }

    form.addEventListener("submit", handleSend);

    startHintLoop();
}
