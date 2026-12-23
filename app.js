"use strict";
/* Kalimora — public static version.
   Guest mode: all progress lives in this browser's localStorage.
   Signed in with Google (auth.js, only when Firebase is configured):
   a copy of the progress also syncs to the learner's own account. */

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const INTERVALS = [1, 3, 7, 14, 30, 60, 120]; // days, by stage
const KIND_LABEL = {
  word: "كلمة", phrase: "عبارة", collocation: "تركيب Collocation",
  phrasal: "فعل مركب", idiom: "Idiom", family: "عائلة كلمات", custom: "كلمتي الخاصة",
};
const LS_KEY = "oxford-words-v1";

/* ---------- catalog ---------- */
const CATALOG = (window.OW_DATA || []).map((r, i) => ({
  id: "w" + i, text: r[0], level: r[1], kind: r[2], pos: r[3] || "",
  meaning: r[4] || "", example: r[5] || "", rank: r[6] || 99999,
}));
const byId = new Map(CATALOG.map((c) => [c.id, c]));

/* ---------- state ---------- */
const todayStr = (d = new Date()) =>
  d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const addDays = (dateStr, days) => {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return todayStr(d);
};

let S = load();
function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const clean = sanitizeState(JSON.parse(raw), false);
      if (clean) return clean;
    }
  } catch (e) { /* fresh start */ }
  return defaultState();
}

/* Strict-ish schema check shared by load() (lenient: repair what we can)
   and backup import (strict: reject anything malformed instead of
   destroying the current state). Returns a clean state or null. */
function sanitizeState(data, strict) {
  const bad = () => { if (strict) throw new Error("invalid-backup"); return null; };
  if (!data || typeof data !== "object" || Array.isArray(data)) return bad();
  if (!data.progress || typeof data.progress !== "object" || Array.isArray(data.progress)) return bad();
  const out = defaultState();
  const dateOk = (v) => v === null || v === undefined ||
    (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));
  const numOk = (v, min, max) => typeof v === "number" && isFinite(v) && v >= min && v <= max;
  for (const [id, pr] of Object.entries(data.progress)) {
    if (!pr || typeof pr !== "object" || Array.isArray(pr)) { if (strict) return bad(); continue; }
    if (!numOk(pr.stage ?? 0, 0, INTERVALS.length - 1) || !dateOk(pr.due) ||
        !numOk(pr.lapses ?? 0, 0, 1e6) || !numOk(pr.seen ?? 0, 0, 1e6) || !dateOk(pr.lastCounted)) {
      if (strict) return bad(); continue;
    }
    out.progress[id] = {
      stage: Math.round(pr.stage ?? 0), due: pr.due || null,
      lapses: Math.round(pr.lapses ?? 0), seen: Math.round(pr.seen ?? 0),
      known: !!pr.known, lastCounted: pr.lastCounted || null,
    };
  }
  if (data.custom !== undefined) {
    if (!Array.isArray(data.custom)) return bad();
    for (const c of data.custom) {
      if (!c || typeof c !== "object" || typeof c.id !== "string" || !c.id ||
          typeof c.text !== "string" || !c.text.trim() ||
          typeof (c.meaning ?? "") !== "string" || typeof (c.example ?? "") !== "string" ||
          (c.level !== undefined && !LEVELS.includes(c.level))) {
        if (strict) return bad(); continue;
      }
      out.custom.push({ id: c.id, text: c.text, meaning: c.meaning || "",
        example: c.example || "", level: c.level || "B1" });
    }
  }
  if (data.settings !== undefined) {
    const st = data.settings;
    if (!st || typeof st !== "object" || Array.isArray(st)) return bad();
    if (st.level !== undefined && !LEVELS.includes(st.level)) return bad();
    if (st.goal !== undefined && !numOk(st.goal, 1, 200)) return bad();
    if (st.cap !== undefined && !numOk(st.cap, 1, 1000)) return bad();
    if (st.rate !== undefined && !numOk(st.rate, 0.3, 2)) return bad();
    out.settings = {
      level: st.level || "B1", goal: Math.round(st.goal ?? 10),
      cap: Math.round(st.cap ?? 60), rate: st.rate ?? 0.9,
      autoplay: !!st.autoplay, mix: st.mix !== false,
    };
  }
  if (data.activity !== undefined) {
    if (!data.activity || typeof data.activity !== "object" || Array.isArray(data.activity)) return bad();
    for (const [d, a] of Object.entries(data.activity)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !a || typeof a !== "object" ||
          !numOk(a.reviews ?? 0, 0, 1e6) || !numOk(a.newCount ?? 0, 0, 1e6) ||
          !numOk(a.xp ?? 0, 0, 1e9) || !numOk(a.correct ?? 0, 0, 1e6)) {
        if (strict) return bad(); continue;
      }
      // Migrate pre-fix freeze entries (reviews:1, nothing else) to 0.
      const syntheticFreeze = a.frozen && (a.reviews ?? 0) <= 1 &&
        !(a.xp > 0) && !(a.correct > 0) && !(a.newCount > 0);
      out.activity[d] = { reviews: syntheticFreeze ? 0 : Math.round(a.reviews ?? 0),
        newCount: Math.round(a.newCount ?? 0), xp: Math.round(a.xp ?? 0),
        correct: Math.round(a.correct ?? 0), ...(a.frozen ? { frozen: true } : {}) };
    }
  }
  if (data.xp !== undefined) {
    if (!numOk(data.xp, 0, 1e12)) return bad();
    out.xp = Math.round(data.xp);
  }
  for (const k of ["freezeUsed", "achievements"]) {
    if (data[k] !== undefined) {
      if (!data[k] || typeof data[k] !== "object" || Array.isArray(data[k])) return bad();
      out[k] = data[k];
    }
  }
  if (data.session !== undefined && data.session !== null) {
    const se = data.session;
    if (!se || typeof se !== "object" || !Array.isArray(se.queue) ||
        !se.queue.every((x) => typeof x === "string") ||
        !numOk(se.idx ?? 0, 0, 1e6)) return bad();
    out.session = { queue: se.queue, idx: Math.round(se.idx ?? 0),
      mode: ["recall", "type", "cloze", "dictation"].includes(se.mode) ? se.mode : "recall",
      date: typeof se.date === "string" ? se.date : todayStr() };
  }
  if (data.studyNext !== undefined) {
    if (!Array.isArray(data.studyNext) ||
        !data.studyNext.every((x) => typeof x === "string")) return bad();
    out.studyNext = data.studyNext;
  }
  if (data.ownerUid !== undefined && data.ownerUid !== null &&
      typeof data.ownerUid !== "string") return bad();
  out.ownerUid = data.ownerUid || null;
  out.updatedAt = numOk(data.updatedAt ?? 0, 0, 1e15) ? data.updatedAt : 0;
  return out;
}
function defaultState() {
  return {
    progress: {},           // id -> {stage, due, lapses, seen, known, lastCounted}
    custom: [],             // {id,text,meaning,example,level}
    settings: { level: "B1", goal: 10, cap: 60, rate: 0.9, autoplay: false, mix: true },
    activity: {},           // date -> {reviews, newCount, xp, correct}
    xp: 0,
    freezeUsed: {},         // "YYYY-MM" -> true
    achievements: {},
    session: null,          // resumable session {queue, idx, mode, date}
    studyNext: [],          // card ids queued to study next session (e.g. duplicate adds)
    ownerUid: null,         // Google account this local progress belongs to (null = guest)
    updatedAt: 0,           // last local change (ms) — used for cloud sync merge
  };
}
let saveWarned = false;
function save() {
  S.updatedAt = Date.now();
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(S));
  } catch (e) {
    // Private mode / full quota: keep the app usable, warn once in Arabic.
    if (!saveWarned) {
      saveWarned = true;
      try { toast("⚠️ المتصفح مش قادر يحفظ تقدمك على الجهاز (وضع خاص أو مساحة ممتلئة). سجّل دخولك بجوجل أو اعمل نسخة احتياطية عشان ما يضيعش."); } catch (_) {}
    }
  }
  // Let auth.js push to the cloud when signed in (debounced there).
  if (window.OW_AUTH && window.OW_AUTH.onLocalSave) window.OW_AUTH.onLocalSave();
}

function customCards() {
  return S.custom.map((c) => ({ id: c.id, text: c.text, level: c.level || "B1", kind: "custom", pos: "", meaning: c.meaning, example: c.example || "", rank: 0 }));
}
function allCards() { return CATALOG.concat(customCards()); }
function cardById(id) {
  return byId.get(id) || customCards().find((c) => c.id === id) || null;
}
function prog(id) { return S.progress[id] || null; }
function activityToday() {
  const t = todayStr();
  if (!S.activity[t]) S.activity[t] = { reviews: 0, newCount: 0, xp: 0, correct: 0 };
  return S.activity[t];
}

/* ---------- streak ---------- */
function dayCounts(d) {
  const a = S.activity[d];
  return !!a && (a.reviews > 0 || a.frozen); // a freeze keeps the streak, counts as no review
}
function streak() {
  let count = 0;
  let d = todayStr();
  if (!dayCounts(d)) d = addDays(d, -1); // today not done yet
  while (dayCounts(d)) { count++; d = addDays(d, -1); }
  return count;
}
function maybeFreeze() {
  // One automatic freeze per month covers a single missed day inside a streak.
  const y = addDays(todayStr(), -1), yy = addDays(todayStr(), -2);
  const month = todayStr().slice(0, 7);
  if (!dayCounts(y) && dayCounts(yy) && !S.freezeUsed[month]) {
    S.activity[y] = { reviews: 0, newCount: 0, xp: 0, correct: 0, frozen: true };
    S.freezeUsed[month] = true;
    save();
    toast("استخدمنا تجميد السلسلة الشهري عشان ما تخسرش أيامك ❄️");
  }
}

/* ---------- speech ---------- */
function speak(text, slow, dictation) {
  if (!("speechSynthesis" in window) || !text) return;
  speechSynthesis.cancel();
  // sb/sth are dictionary shorthand, never spoken as letters: expand them
  // for learning, drop them in dictation so the heard form is typeable.
  let spoken = dictation ? cleanHead(text)
    : String(text).replace(/\bsb\b/gi, "somebody").replace(/\bsth\b/gi, "something");
  const u = new SpeechSynthesisUtterance(spoken.replace(/\s*\/\s*/g, ", "));
  u.lang = "en-US";
  u.rate = slow ? Math.min(0.65, S.settings.rate) : S.settings.rate;
  const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.startsWith("en"));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

/* ---------- navigation ---------- */
const $ = (s) => document.querySelector(s);
function show(view) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = true));
  $("#view-" + view).hidden = false;
  document.querySelectorAll(".bottomnav button").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === view));
  window.scrollTo(0, 0);
  if (view === "home") renderHome();
  if (view === "library") renderLibrary(true);
  if (view === "tracker") renderTracker();
  if (view === "settings") renderSettings();
}
document.querySelectorAll(".bottomnav button").forEach((b) =>
  b.addEventListener("click", () => show(b.dataset.view)));

let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3400);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
/* Normalize English text for dedupe/answers: case, punctuation, spacing.
   "follow-up" == "follow up", "Of course." == "of course". */
function normText(s) {
  return String(s ?? "").toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .replace(/\s+/g, " ").trim();
}
/* Normalize Arabic for search: diacritics/tatweel off, إ/أ/آ->ا, ة->ه, ى->ي. */
function normAr(s) {
  return String(s ?? "")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/ؤ/g, "و").replace(/ئ/g, "ي");
}
function normSearch(s) { return normText(normAr(s)); }
/* "work for sb/sth" -> "work for" (the form a learner can actually type/hear). */
function cleanHead(text) {
  return String(text ?? "")
    .replace(/\b(sb|sth)(\s*\/\s*(sb|sth))*\b/gi, " ")
    .replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
}
function hasPlaceholder(text) { return /\b(sb|sth)\b/i.test(text || ""); }

/* ---------- home ---------- */
function dueCards() {
  const t = todayStr();
  return Object.entries(S.progress)
    .filter(([, p]) => !p.known && p.due && p.due <= t)
    .map(([id]) => cardById(id)).filter(Boolean);
}
function renderHome() {
  maybeFreeze();
  const act = activityToday();
  $("#pill-streak").innerHTML = "🔥 <bdi>" + streak() + "</bdi>";
  $("#pill-xp").innerHTML = "⭐ <bdi>" + S.xp + "</bdi>";
  $("#goal-done").textContent = act.newCount;
  $("#goal-total").innerHTML = "من <bdi>" + S.settings.goal + "</bdi> اليوم";
  const frac = Math.min(1, act.newCount / Math.max(1, S.settings.goal));
  $("#goal-ring").style.strokeDashoffset = String(326.7 * (1 - frac));
  const entries = Object.values(S.progress);
  $("#stat-due").textContent = dueCards().length;
  $("#stat-learned").textContent = entries.length;
  // "Known" (عارفها) is self-reported, never counted as mastered.
  $("#stat-mastered").textContent = entries.filter((p) => p.stage >= 5 && !p.known).length;
  $("#sel-level").value = S.settings.level;
  $("#sel-goal").value = String(S.settings.goal);
  const lvlCards = CATALOG.filter((c) => c.level === S.settings.level && c.kind === "word");
  const done = lvlCards.filter((c) => prog(c.id)).length;
  $("#level-progress-bar").style.width = (lvlCards.length ? (100 * done) / lvlCards.length : 0) + "%";
  const remaining = lvlCards.length - done;
  const days = Math.ceil(remaining / Math.max(1, S.settings.goal));
  $("#level-progress-text").textContent =
    `بدأت ${done} من ${lvlCards.length} كلمة في ${S.settings.level}` +
    (remaining > 0 ? ` — بمعدلك الحالي تخلص المستوى في حوالي ${days} يوم.` : " — خلصت المستوى ده 🎉");
  // A saved session survives to the next day instead of vanishing silently.
  const resume = S.session && S.session.idx < S.session.queue.length;
  $("#btn-resume").hidden = !resume;
  if (resume) {
    const left = S.session.queue.length - S.session.idx;
    $("#btn-resume").textContent = S.session.date === todayStr()
      ? `كمّل الجلسة من مكان ما وقفت (فاضل ${left})`
      : `كمّل جلستك اللي وقفتها يوم ${S.session.date} (فاضل ${left})`;
  }
  $("#home-hint").textContent = act.reviews > 0
    ? `عملت النهاردة ${act.reviews} مراجعة. كمل على نفس النفس 💪`
    : "جلسة النهاردة: مراجعات مستحقة الأول، وبعدها كلمات جديدة من مستواك.";
  // kind tiles
  const counts = {};
  CATALOG.forEach((c) => (counts[c.kind] = (counts[c.kind] || 0) + 1));
  const tiles = [
    ["word", "كلمات Oxford"], ["phrase", "عبارات Phrases"], ["collocation", "تراكيب Collocations"],
    ["phrasal", "أفعال مركبة"], ["idiom", "Idioms"], ["family", "عائلات كلمات"],
  ];
  $("#kind-grid").innerHTML = tiles.map(([k, label]) =>
    `<button class="kind-tile" data-kind="${k}"><strong>${label}</strong><span><bdi>${counts[k] || 0}</bdi> عنصر</span></button>`).join("");
  document.querySelectorAll(".kind-tile").forEach((t) =>
    t.addEventListener("click", () => { $("#lib-kind").value = t.dataset.kind; show("library"); }));
}
$("#sel-level").addEventListener("change", (e) => { S.settings.level = e.target.value; save(); renderHome(); });
$("#sel-goal").addEventListener("change", (e) => { S.settings.goal = +e.target.value; save(); renderHome(); });

/* ---------- session building ---------- */
function buildQueue() {
  const cap = Math.max(1, S.settings.cap); // cap = TOTAL cards in the session
  const seenText = new Set();
  const queue = [];
  const push = (c) => {
    if (!c || queue.length >= cap) return false;
    const key = normText(c.text);
    if (seenText.has(key)) return false; // same text as phrase+collocation etc: study once
    seenText.add(key);
    queue.push(c.id);
    return true;
  };
  // 0) cards explicitly queued (e.g. duplicate add) come first
  const queued = (S.studyNext || []).map(cardById).filter(Boolean);
  S.studyNext = [];
  queued.forEach(push);
  // 1) due reviews, oldest first
  dueCards()
    .sort((a, b) => (prog(a.id).due < prog(b.id).due ? -1 : 1))
    .forEach(push);
  // 2) new cards up to today's goal, within the total cap
  const act = activityToday();
  const newQuota = Math.max(0, S.settings.goal - act.newCount);
  const fresh = [];
  for (const c of customCards()) if (!prog(c.id)) fresh.push(c);
  const lvlIdx = LEVELS.indexOf(S.settings.level);
  const words = CATALOG
    .filter((c) => c.kind === "word" && c.level === S.settings.level && !prog(c.id))
    .sort((a, b) => a.rank - b.rank);
  const expr = S.settings.mix ? CATALOG
    .filter((c) => c.kind !== "word" && LEVELS.indexOf(c.level) <= lvlIdx + 1 && !prog(c.id))
    .sort((a, b) => a.rank - b.rank) : [];
  let wi = 0, ei = 0, added = 0;
  const freshLimit = Math.max(newQuota, fresh.length); // custom words always fit the goal
  while (added < freshLimit && queue.length < cap && (wi < words.length || ei < expr.length || fresh.length)) {
    let next = null;
    if (fresh.length) next = fresh.shift();
    else if (expr.length && added % 5 === 4 && ei < expr.length) next = expr[ei++];
    else if (wi < words.length) next = words[wi++];
    else if (ei < expr.length) next = expr[ei++];
    if (!next) break;
    if (push(next)) added++;
  }
  return queue;
}

/* ---------- study ---------- */
let session = null; // {queue:[ids], idx, mode, revealed, repeats:{}, lastGrade, single}
function startSession(resume) {
  if (resume && S.session) {
    session = { queue: S.session.queue.slice(), idx: S.session.idx, mode: S.session.mode || "recall", repeats: {}, lastGrade: null, single: false };
  } else {
    const queue = buildQueue();
    if (!queue.length) { toast("مفيش حاجة مستحقة دلوقتي. ارجع بكرة أو زوّد هدفك اليومي 🎉"); save(); return; }
    session = { queue, idx: 0, mode: "recall", repeats: {}, lastGrade: null, single: false };
  }
  setMode(session.mode);
  persistSession(); // saved from the first moment, not only after grading
  show("study");
  renderCard();
}
function persistSession() {
  // A single card studied from the library never touches the saved
  // daily session.
  if (session && session.single) { save(); return; }
  if (session && session.idx < session.queue.length) {
    S.session = { queue: session.queue, idx: session.idx, mode: session.mode, date: todayStr() };
  } else S.session = null;
  save();
}
$("#btn-start").addEventListener("click", () => startSession(false));
$("#btn-resume").addEventListener("click", () => startSession(true));
$("#btn-exit-study").addEventListener("click", () => {
  const wasSingle = session && session.single;
  persistSession();
  if (wasSingle) session = null; // saved daily session (if any) stays intact
  show("home");
});

function setMode(mode) {
  if (session) session.mode = mode;
  document.querySelectorAll("#mode-row .chip").forEach((c) => {
    const on = c.dataset.mode === mode;
    c.classList.toggle("active", on);
    c.setAttribute("aria-pressed", on ? "true" : "false");
  });
}
document.querySelectorAll("#mode-row .chip").forEach((c) =>
  c.addEventListener("click", () => { if (!session) return; setMode(c.dataset.mode); renderCard(); }));

function currentCard() { return session ? cardById(session.queue[session.idx]) : null; }

function renderCard() {
  if (!session) return;
  const card = currentCard();
  const box = $("#flashcard");
  $("#grade-row").hidden = true;
  $("#mode-row").hidden = false;
  $("#btn-known").hidden = false;
  $("#btn-undo").hidden = !session.lastGrade;
  if (!card) { finishSession(); return; }
  $("#study-count").textContent = `${session.idx + 1} / ${session.queue.length}`;
  $("#study-progress-bar").style.width = (100 * session.idx) / session.queue.length + "%";
  session.revealed = false;
  const meta = `<div class="card-meta">
      <span class="tag gold">${esc(card.level)}${card.level === "C2" ? " · بعد Oxford" : ""}</span>
      <span class="tag">${esc(KIND_LABEL[card.kind] || card.kind)}</span>
      ${card.pos ? `<span class="tag">${esc(card.pos)}</span>` : ""}
    </div>`;
  const speakRow = `<div class="speak-row">
      <button class="speak-btn" data-speak="word">🔊 اسمع الكلمة</button>
      <button class="speak-btn" data-speak="slow">🐢 قولها وراها ببطء</button>
      ${card.example ? `<button class="speak-btn" data-speak="example">🔊 اسمع المثال</button>` : ""}
    </div>`;
  let body = "";
  if (session.mode === "recall") {
    body = `${meta}
      <div class="card-word ${card.text.length > 18 ? "small" : ""}">${esc(card.text)}</div>
      ${speakRow}
      <p class="hint">افتكر المعنى في سرك الأول، وبعدين اكشف الإجابة.</p>
      <button class="btn btn-primary reveal-btn" id="btn-reveal">اكشف المعنى</button>
      <div id="reveal-zone"></div>`;
  } else if (session.mode === "type") {
    body = `${meta}
      <div class="card-meaning">${esc(card.meaning || "—")}</div>
      <p class="hint">اكتب الكلمة أو التعبير بالإنجليزي:${hasPlaceholder(card.text) ? " (من غير sb/sth، دي اختصارات قواميس)" : ""}</p>
      <input class="type-input" id="type-input" dir="ltr" autocomplete="off" placeholder="type here…">
      <button class="btn btn-primary reveal-btn" id="btn-check">اتأكد</button>
      <div id="reveal-zone"></div>`;
  } else if (session.mode === "cloze") {
    const blanked = blankExample(card);
    session.clozeAnswer = blanked ? blanked.answer : null;
    if (blanked) {
      body = `${meta}
        <div class="card-example" style="font-size:1.2rem">${esc(blanked.text)}</div>
        <p class="hint">إيه الكلمة الناقصة؟ معناها: ${esc(card.meaning || "")}</p>
        <input class="type-input" id="type-input" dir="ltr" autocomplete="off" placeholder="type here…">
        <button class="btn btn-primary reveal-btn" id="btn-check">اتأكد</button>
        <div id="reveal-zone"></div>`;
    } else {
      // No usable blank in the example: fall back to type-from-meaning
      // instead of showing the full example with a fake blank at the end.
      body = `${meta}
        <div class="card-meaning">${esc(card.meaning || "—")}</div>
        <p class="hint">مثال الكارت ده مش مناسب لملء الفراغ، فاكتب التعبير من معناه:${hasPlaceholder(card.text) ? " (من غير sb/sth)" : ""}</p>
        <input class="type-input" id="type-input" dir="ltr" autocomplete="off" placeholder="type here…">
        <button class="btn btn-primary reveal-btn" id="btn-check">اتأكد</button>
        <div id="reveal-zone"></div>`;
    }
  } else { // dictation
    body = `${meta}
      <p class="hint">اسمع الكلمة واكتبها زي ما سمعتها:</p>
      <div class="speak-row"><button class="speak-btn" data-speak="word">🔊 اسمع</button>
      <button class="speak-btn" data-speak="slow">🐢 ببطء</button></div>
      <input class="type-input" id="type-input" dir="ltr" autocomplete="off" placeholder="type what you hear…">
      <button class="btn btn-primary reveal-btn" id="btn-check">اتأكد</button>
      <div id="reveal-zone"></div>`;
  }
  box.innerHTML = body;
  box.querySelectorAll("[data-speak]").forEach((b) =>
    b.addEventListener("click", () => {
      const dict = session.mode === "dictation";
      if (b.dataset.speak === "word") speak(card.text, false, dict);
      else if (b.dataset.speak === "slow") speak(card.text, true, dict);
      else speak(card.example);
    }));
  const revealBtn = $("#btn-reveal");
  if (revealBtn) revealBtn.addEventListener("click", () => reveal(card));
  const checkBtn = $("#btn-check");
  if (checkBtn) {
    const submit = () => {
      const val = normText($("#type-input").value || "");
      const accepted = new Set([
        normText(card.text), normText(cleanHead(card.text)),
        normText(card.text.replace(/\s*\/.*$/, "")),
        normText(cleanHead(card.text).replace(/\s*\/.*$/, "")),
      ]);
      // slash alternatives: "work for sb/sth" also accepts sb / sth forms
      card.text.split("/").forEach((part) => accepted.add(normText(part)));
      if (session.clozeAnswer) accepted.add(normText(session.clozeAnswer));
      reveal(card, val.length > 0 && accepted.has(val));
    };
    checkBtn.addEventListener("click", submit);
    $("#type-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    $("#type-input").focus();
  }
  if (S.settings.autoplay && session.mode === "recall") speak(card.text);
  if (session.mode === "dictation") speak(card.text, false, true); // cleaned, typeable form
}

const IRREGULAR = {
  be: ["am", "is", "are", "was", "were", "been", "being"],
  do: ["does", "did", "done", "doing"], have: ["has", "had", "having"],
  go: ["goes", "went", "gone", "going"], get: ["gets", "got", "getting"],
  make: ["makes", "made", "making"], take: ["takes", "took", "taken", "taking"],
  come: ["comes", "came", "coming"], see: ["sees", "saw", "seen", "seeing"],
  give: ["gives", "gave", "given", "giving"], find: ["finds", "found", "finding"],
  think: ["thinks", "thought", "thinking"], tell: ["tells", "told", "telling"],
  become: ["becomes", "became", "becoming"], leave: ["leaves", "left", "leaving"],
  feel: ["feels", "felt", "feeling"], put: ["puts", "putting"], bring: ["brings", "brought", "bringing"],
  begin: ["begins", "began", "begun", "beginning"], keep: ["keeps", "kept", "keeping"],
  hold: ["holds", "held", "holding"], write: ["writes", "wrote", "written", "writing"],
  stand: ["stands", "stood", "standing"], hear: ["hears", "heard", "hearing"],
  let: ["lets", "letting"], mean: ["means", "meant", "meaning"],
  set: ["sets", "setting"], meet: ["meets", "met", "meeting"],
  run: ["runs", "ran", "running"], pay: ["pays", "paid", "paying"],
  sit: ["sits", "sat", "sitting"], speak: ["speaks", "spoke", "spoken", "speaking"],
  lie: ["lies", "lay", "lain", "lying"], lead: ["leads", "led", "leading"],
  read: ["reads", "reading"], grow: ["grows", "grew", "grown", "growing"],
  lose: ["loses", "lost", "losing"], fall: ["falls", "fell", "fallen", "falling"],
  send: ["sends", "sent", "sending"], build: ["builds", "built", "building"],
  understand: ["understands", "understood", "understanding"],
  draw: ["draws", "drew", "drawn", "drawing"], break: ["breaks", "broke", "broken", "breaking"],
  spend: ["spends", "spent", "spending"], cut: ["cuts", "cutting"],
  rise: ["rises", "rose", "risen", "rising"], drive: ["drives", "drove", "driven", "driving"],
  buy: ["buys", "bought", "buying"], wear: ["wears", "wore", "worn", "wearing"],
  choose: ["chooses", "chose", "chosen", "choosing"],
};
function wordForms(w) {
  const forms = new Set([w]);
  (IRREGULAR[w] || []).forEach((f) => forms.add(f));
  forms.add(w + "s"); forms.add(w + "es"); forms.add(w + "d"); forms.add(w + "ed"); forms.add(w + "ing");
  if (w.endsWith("e")) { forms.add(w.slice(0, -1) + "ing"); forms.add(w + "d"); }
  if (/[^aeiou]y$/.test(w)) { forms.add(w.slice(0, -1) + "ies"); forms.add(w.slice(0, -1) + "ied"); }
  if (/[^aeiou][aeiou][^aeiouwxy]$/.test(w)) {
    const dbl = w + w[w.length - 1];
    forms.add(dbl + "ed"); forms.add(dbl + "ing");
  }
  return forms;
}
/* Find the headword (cleaned of sb/sth, inflections allowed) inside the
   example and blank it. Returns {text, answer} or null when there is no
   honest blank to make — caller falls back gracefully. */
function blankExample(card) {
  if (!card.example) return null;
  const headTokens = cleanHead(card.text).toLowerCase().split(/\s+/).filter(Boolean)
    .map((t) => t.replace(/[^a-z0-9']/g, ""));
  if (!headTokens.length) return null;
  const tokens = [...card.example.matchAll(/[A-Za-z0-9']+/g)]
    .map((m) => ({ word: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
  const numberWords = new Set(["one","two","three","four","five","six","seven","eight","nine","ten",
    "eleven","twelve","twenty","thirty","forty","fifty","hundred","thousand","a","an"]);
  const tokenMatches = (head, word) => {
    if (head === "x") return /^\d+$/.test(word) || numberWords.has(word);
    return wordForms(head).has(word);
  };
  for (let i = 0; i + headTokens.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < headTokens.length; j++) {
      if (!tokenMatches(headTokens[j], tokens[i + j].word)) { ok = false; break; }
    }
    if (ok) {
      const from = tokens[i].start, to = tokens[i + headTokens.length - 1].end;
      return {
        text: card.example.slice(0, from) + "_____" + card.example.slice(to),
        answer: card.example.slice(from, to),
      };
    }
  }
  return null;
}

function reveal(card, typedOk) {
  if (session.revealed) return;
  session.revealed = true;
  const zone = $("#reveal-zone");
  const fb = typedOk === undefined ? "" :
    typedOk ? `<p class="feedback ok">صح ✅</p>` : `<p class="feedback bad">مش بالظبط — الإجابة تحت 👇</p>`;
  const wordAlreadyShown = session.mode === "recall";
  zone.innerHTML = `${fb}
    ${wordAlreadyShown ? "" : `<div class="card-word ${card.text.length > 18 ? "small" : ""}">${esc(card.text)}</div>`}
    <div class="card-meaning">${esc(card.meaning || "—")}</div>
    ${card.example ? `<p class="card-example">${esc(card.example)}</p>` : ""}
    <div class="speak-row">
      <button class="speak-btn" id="rv-word">🔊 الكلمة</button>
      ${card.example ? `<button class="speak-btn" id="rv-ex">🔊 المثال</button>` : ""}
    </div>`;
  const w = $("#rv-word"); if (w) w.addEventListener("click", () => speak(card.text));
  const e = $("#rv-ex"); if (e) e.addEventListener("click", () => speak(card.example));
  const rb = $("#btn-reveal"); if (rb) rb.hidden = true;
  const cb = $("#btn-check"); if (cb) cb.hidden = true;
  $("#grade-row").hidden = false;
  if (S.settings.autoplay) speak(card.text); // respect the autoplay setting
}

document.querySelectorAll("#grade-row .btn").forEach((b) =>
  b.addEventListener("click", () => grade(b.dataset.grade)));

/* Full snapshot so Undo rolls back counters/XP/queue too, not just the card. */
function snapshotForUndo(card) {
  const t = todayStr();
  return {
    id: card.id,
    prev: prog(card.id) ? JSON.parse(JSON.stringify(prog(card.id))) : null,
    activityDate: t,
    activityPrev: S.activity[t] ? JSON.parse(JSON.stringify(S.activity[t])) : null,
    xpPrev: S.xp,
    achievementsPrev: JSON.parse(JSON.stringify(S.achievements)),
    queuePrev: session.queue.slice(),
    repeatsPrev: JSON.parse(JSON.stringify(session.repeats)),
  };
}

function grade(g) {
  const card = currentCard();
  if (!card) return;
  const t = todayStr();
  const undoSnap = snapshotForUndo(card);
  const prev = undoSnap.prev;
  const p = prog(card.id) || { stage: 0, due: null, lapses: 0, seen: 0, known: false, lastCounted: null };
  const isNew = !prev;
  // Grading a card marked "known" returns it to the review cycle.
  p.known = false;
  // honest counters: count once per card per day
  const counted = p.lastCounted !== t;
  // Ladder 1/3/7/14/30/60/120: stage = index of the interval earned next.
  // A brand-new card graded "good" comes back tomorrow (+1), not +3.
  const maxStage = INTERVALS.length - 1;
  if (g === "forgot") {
    p.stage = 0; p.lapses++; p.due = addDays(t, INTERVALS[0]);
  } else if (g === "hard") {
    p.due = addDays(t, INTERVALS[Math.max(0, p.stage - 1)]);
  } else if (g === "good") {
    p.due = addDays(t, INTERVALS[Math.min(p.stage, maxStage)]);
    p.stage = Math.min(p.stage + 1, maxStage);
  } else { // easy
    p.due = addDays(t, INTERVALS[Math.min(p.stage + 1, maxStage)]);
    p.stage = Math.min(p.stage + 2, maxStage);
  }
  p.seen++;
  if (counted) {
    p.lastCounted = t;
    const act = activityToday();
    act.reviews++;
    if (isNew) act.newCount++;
    if (g === "good" || g === "easy") act.correct++;
    const gained = g === "forgot" ? 2 : g === "hard" ? 5 : g === "good" ? 10 : 12;
    act.xp += gained; S.xp += gained;
  }
  S.progress[card.id] = p;
  session.lastGrade = undoSnap;
  checkAchievements();
  // forgotten cards requeue up to twice inside the session, uncounted
  if (g === "forgot") {
    session.repeats[card.id] = (session.repeats[card.id] || 0) + 1;
    if (session.repeats[card.id] <= 2) session.queue.push(card.id);
  }
  session.idx++;
  persistSession();
  renderCard();
}

$("#btn-known").addEventListener("click", () => {
  if (!session) return;
  const card = currentCard();
  if (!card) return;
  const undoSnap = snapshotForUndo(card);
  const prev = undoSnap.prev;
  // Self-reported "known": skipped from reviews, but NOT mastered and
  // stage is left honest. Grading it later returns it to the cycle.
  S.progress[card.id] = {
    stage: prev ? prev.stage : 0, due: null,
    lapses: prev ? prev.lapses : 0, seen: (prev ? prev.seen : 0) + 1,
    known: true, lastCounted: prev ? prev.lastCounted : null,
  };
  session.lastGrade = undoSnap;
  session.idx++;
  persistSession();
  toast("تمام، هنعديها ومش هتظهر في مراجعاتك.");
  renderCard();
});

$("#btn-undo").addEventListener("click", () => {
  if (!session || !session.lastGrade) return;
  const snap = session.lastGrade;
  if (snap.prev) S.progress[snap.id] = snap.prev; else delete S.progress[snap.id];
  // Roll back today's counters and XP so re-grading counts exactly once.
  if (snap.activityPrev) S.activity[snap.activityDate] = snap.activityPrev;
  else delete S.activity[snap.activityDate];
  S.xp = snap.xpPrev;
  S.achievements = snap.achievementsPrev;
  session.queue = snap.queuePrev;
  session.repeats = snap.repeatsPrev;
  session.lastGrade = null;
  session.idx = Math.max(0, session.idx - 1);
  persistSession();
  renderCard();
});

function finishSession() {
  const wasSingle = session && session.single;
  session = null;
  if (!wasSingle) S.session = null; // single-card study keeps the saved daily session
  save();
  const act = activityToday();
  const savedLeft = S.session ? S.session.queue.length - S.session.idx : 0;
  $("#flashcard").innerHTML = `<div style="font-size:3rem">🎉</div>
    <h2>${wasSingle ? "خلصت الكارت ده!" : "خلصت جلسة النهاردة!"}</h2>
    <p class="hint">راجعت <bdi>${act.reviews}</bdi> كارت النهاردة، منهم <bdi>${act.newCount}</bdi> جديد، وكسبت <bdi>${act.xp}</bdi> نقطة خبرة. سلسلتك دلوقتي <bdi>${streak()}</bdi> يوم 🔥${wasSingle && savedLeft > 0 ? `<br>جلستك اليومية لسه محفوظة، فاضل فيها <bdi>${savedLeft}</bdi> كارت.` : ""}</p>
    <button class="btn btn-primary" id="btn-finish-home">ارجع للرئيسية</button>`;
  $("#btn-finish-home").addEventListener("click", () => show("home"));
  // No live study controls on the end screen (they used to throw errors).
  $("#grade-row").hidden = true;
  $("#mode-row").hidden = true;
  $("#btn-undo").hidden = true;
  $("#btn-known").hidden = true;
  $("#study-count").textContent = "";
  $("#study-progress-bar").style.width = "100%";
}

/* ---------- achievements ---------- */
const ACHIEVEMENTS = [
  ["first", "🌱", "أول خطوة", "أول مراجعة", () => totalReviews() >= 1],
  ["streak3", "🔥", "3 أيام متتالية", "حافظ على السلسلة 3 أيام", () => streak() >= 3],
  ["streak7", "🔥", "أسبوع كامل", "7 أيام متتالية", () => streak() >= 7],
  ["streak30", "🏆", "شهر من الالتزام", "30 يوم متتالي", () => streak() >= 30],
  ["words100", "📚", "100 كلمة", "ابدأ 100 كلمة", () => learnedCount() >= 100],
  ["words500", "📖", "500 كلمة", "ابدأ 500 كلمة", () => learnedCount() >= 500],
  ["words1000", "🎓", "1000 كلمة", "ابدأ 1000 كلمة", () => learnedCount() >= 1000],
  ["master50", "⭐", "50 إتقان", "أتقن 50 كلمة", () => masteredCount() >= 50],
  ["xp1000", "💎", "1000 نقطة", "اجمع 1000 نقطة خبرة", () => S.xp >= 1000],
];
function totalReviews() { return Object.values(S.activity).reduce((a, x) => a + x.reviews, 0); }
function learnedCount() { return Object.values(S.progress).filter((p) => !p.known).length; }
function masteredCount() { return Object.values(S.progress).filter((p) => p.stage >= 5 && !p.known).length; }
function checkAchievements() {
  for (const [id, icon, name, , test] of ACHIEVEMENTS) {
    if (!S.achievements[id] && test()) {
      S.achievements[id] = todayStr();
      toast(`إنجاز جديد ${icon} ${name}!`);
    }
  }
  save();
}

/* ---------- library ---------- */
let libShown = 60;
function libFiltered() {
  const q = normSearch($("#lib-search").value || "");
  const lv = $("#lib-level").value, kind = $("#lib-kind").value;
  const score = (c) => {
    if (!q) return 0;
    const text = normSearch(c.text), meaning = normSearch(c.meaning || "");
    if (text.startsWith(q)) return 0;
    if (text.split(" ").some((w) => w.startsWith(q))) return 1;
    if (text.includes(q)) return 2;
    if (meaning.startsWith(q)) return 3;
    if (meaning.split(" ").some((w) => w.startsWith(q))) return 4;
    return 5;
  };
  return allCards().filter((c) =>
    (!lv || c.level === lv) &&
    (!kind || c.kind === kind) &&
    (!q || normSearch(c.text).includes(q) || normSearch(c.meaning || "").includes(q))
  ).sort((a, b) => score(a) - score(b) ||
    LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.rank - b.rank ||
    a.text.localeCompare(b.text));
}
function statusDot(c) {
  const p = prog(c.id);
  const dot = (cls, label) =>
    `<span class="dot ${cls}" role="img" aria-label="${label}" title="${label}"></span>`;
  if (!p) return dot("", "لسه ما بدأتهاش");
  if (p.known) return dot("known", "عارفها");
  if (p.stage >= 5) return dot("mastered", "أتقنتها");
  if (p.stage >= 2) return dot("review", "في المراجعة");
  return dot("learning", "بتتعلمها");
}
function renderLibrary(reset) {
  if (reset) libShown = 60;
  const list = libFiltered();
  $("#lib-count").innerHTML = `<bdi>${list.length}</bdi> عنصر` +
    (list.length > libShown ? ` — عارض أول <bdi>${libShown}</bdi>` : "");
  $("#lib-list").innerHTML = list.slice(0, libShown).map((c) => `
    <div class="lib-item" data-id="${c.id}" role="button" tabindex="0" aria-label="${esc(c.text)}">
      <div><div class="lib-word">${esc(c.text)}</div><div class="lib-meaning">${esc(c.meaning || "")}</div></div>
      <div class="lib-side"><span class="tag">${esc(c.level)}</span>${statusDot(c)}</div>
    </div>`).join("");
  $("#btn-lib-more").hidden = list.length <= libShown;
  document.querySelectorAll("#lib-list .lib-item").forEach((el) => {
    el.addEventListener("click", () => openDetail(el.dataset.id));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(el.dataset.id); }
    });
  });
}
["lib-search", "lib-level", "lib-kind"].forEach((id) =>
  document.getElementById(id).addEventListener("input", () => renderLibrary(true)));
$("#btn-lib-more").addEventListener("click", () => { libShown += 60; renderLibrary(false); });

function openDetail(id) {
  const c = cardById(id);
  if (!c) return;
  const p = prog(id);
  const isCustom = c.kind === "custom";
  $("#detail-body").innerHTML = `
    <div class="card-meta"><span class="tag gold">${esc(c.level)}${c.level === "C2" ? " · بعد Oxford" : ""}</span>
    <span class="tag">${esc(KIND_LABEL[c.kind] || c.kind)}</span>${c.pos ? `<span class="tag">${esc(c.pos)}</span>` : ""}</div>
    <div class="card-word ${c.text.length > 18 ? "small" : ""}" style="text-align:center;margin:.6rem 0">${esc(c.text)}</div>
    <div class="card-meaning" style="text-align:center">${esc(c.meaning || "—")}</div>
    ${c.example ? `<p class="card-example" style="text-align:center">${esc(c.example)}</p>` : ""}
    <p class="hint" style="text-align:center">${p ? (p.known ? "معلّمة إنك عارفها" : `مرحلة المراجعة <bdi>${p.stage + 1}</bdi> · المراجعة الجاية ${p.due || "—"} · نسيتها <bdi>${p.lapses}</bdi> مرة`) : "لسه ما بدأتهاش"}</p>
    <div class="speak-row">
      <button class="speak-btn" id="dt-word">🔊 الكلمة</button>
      ${c.example ? `<button class="speak-btn" id="dt-ex">🔊 المثال</button>` : ""}
      <button class="btn btn-primary" id="dt-study">ادرسها دلوقتي</button>
      <button class="btn btn-ghost" id="dt-close">اقفل</button>
    </div>
    ${isCustom ? `
    <form id="dt-edit-form" class="dt-edit">
      <h3>تعديل كلمتك الخاصة</h3>
      <label>الكلمة أو التعبير بالإنجليزي
        <input id="dt-edit-text" required dir="ltr" value="${esc(c.text)}"></label>
      <label>المعنى بالعربي
        <input id="dt-edit-meaning" required value="${esc(c.meaning)}"></label>
      <label>مثال في جملة (اختياري)
        <input id="dt-edit-example" dir="ltr" value="${esc(c.example || "")}"></label>
      <label>المستوى التقريبي
        <select id="dt-edit-level">${LEVELS.map((lv) =>
          `<option ${lv === c.level ? "selected" : ""}>${lv}</option>`).join("")}</select></label>
      <div class="row">
        <button class="btn btn-primary" type="submit">احفظ التعديل</button>
        <button class="btn btn-danger" type="button" id="dt-delete">احذف الكلمة</button>
      </div>
      <p class="hint" id="dt-edit-msg"></p>
    </form>` : ""}`;
  openModal("detail-modal");
  $("#dt-word").addEventListener("click", () => speak(c.text));
  const ex = $("#dt-ex"); if (ex) ex.addEventListener("click", () => speak(c.example));
  $("#dt-close").addEventListener("click", () => closeModal("detail-modal"));
  $("#dt-study").addEventListener("click", () => {
    closeModal("detail-modal");
    // Isolated single-card session: the saved daily session is untouched.
    session = { queue: [id], idx: 0, mode: "recall", repeats: {}, lastGrade: null, single: true };
    setMode("recall"); show("study"); renderCard();
  });
  if (isCustom) {
    $("#dt-edit-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const text = $("#dt-edit-text").value.trim();
      const meaning = $("#dt-edit-meaning").value.trim();
      if (!text || !meaning) {
        $("#dt-edit-msg").textContent = "الكلمة والمعنى لازم يكونوا موجودين.";
        return;
      }
      const clash = allCards().find((x) => x.id !== id && normText(x.text) === normText(text));
      if (clash) {
        $("#dt-edit-msg").textContent = "في عنصر تاني بنفس النص أصلًا في المكتبة.";
        return;
      }
      const item = S.custom.find((x) => x.id === id);
      if (!item) return;
      item.text = text; item.meaning = meaning;
      item.example = $("#dt-edit-example").value.trim();
      item.level = $("#dt-edit-level").value;
      save();
      toast("اتعدلت كلمتك ✅");
      openDetail(id);
      if (!$("#view-library").hidden) renderLibrary(false);
    });
    $("#dt-delete").addEventListener("click", () => {
      if (!confirm(`تحذف «${c.text}» نهائيًا من كلماتك الخاصة؟ تقدمها هيتمسح معاها.`)) return;
      S.custom = S.custom.filter((x) => x.id !== id);
      delete S.progress[id];
      S.studyNext = (S.studyNext || []).filter((x) => x !== id);
      save();
      closeModal("detail-modal");
      toast("اتحذفت الكلمة.");
      if (!$("#view-library").hidden) renderLibrary(false);
      renderHome();
    });
  }
}

/* ---------- modals: Esc, focus trap, focus restore ---------- */
let modalReturnFocus = null;
function openModal(id) {
  modalReturnFocus = document.activeElement;
  const m = document.getElementById(id);
  m.hidden = false;
  const focusables = m.querySelectorAll("button, input, select, textarea, [tabindex]");
  if (focusables.length) focusables[0].focus();
}
function closeModal(id) {
  document.getElementById(id).hidden = true;
  if (modalReturnFocus && modalReturnFocus.focus) modalReturnFocus.focus();
  modalReturnFocus = null;
}
document.addEventListener("keydown", (e) => {
  const open = [...document.querySelectorAll(".modal")].find((m) => !m.hidden);
  if (!open) return;
  if (e.key === "Escape") { closeModal(open.id); return; }
  if (e.key === "Tab") {
    const f = [...open.querySelectorAll("button, input, select, textarea, [tabindex]")]
      .filter((el) => !el.disabled && el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
["detail-modal", "placement-modal"].forEach((id) => {
  document.getElementById(id).addEventListener("click", (e) => {
    if (e.target.id === id) closeModal(id);
  });
});

/* ---------- add custom ---------- */
function queueForStudy(id) {
  if (!S.studyNext.includes(id)) S.studyNext.push(id);
}
function addCustom(text, meaning, example, level) {
  const norm = normText(text);
  const existing = allCards().find((c) => normText(c.text) === norm);
  if (existing) {
    queueForStudy(existing.id); // duplicate add still queues it for study
    save();
    return { existing };
  }
  const id = "c" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  S.custom.push({ id, text: text.trim(), meaning: meaning.trim(), example: (example || "").trim(), level });
  save();
  return { id };
}
$("#add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const r = addCustom($("#add-text").value, $("#add-meaning").value, $("#add-example").value, $("#add-level").value);
  if (r.existing) {
    $("#add-msg").textContent = "دي موجودة أصلًا في المكتبة — ضفناها لجلستك الجاية وفتحناها لك.";
    openDetail(r.existing.id);
  } else {
    $("#add-msg").textContent = "اتضافت ✅ وهتقابلك أول حاجة في جلسة النهاردة.";
    e.target.reset(); $("#add-level").value = "B1";
  }
});
function parseBulkLine(line) {
  // Separators, in order: tab, " | ", " = ", " - ", then the boundary
  // where Arabic meaning starts (so English phrases containing commas
  // like "take care, please, اعتني" stay intact). A plain comma is only
  // a separator when nothing else matches and there is exactly one.
  let parts = null;
  if (line.includes("\t")) parts = line.split("\t");
  else if (line.includes(" | ")) parts = line.split(" | ");
  else if (line.includes(" = ")) parts = line.split(" = ");
  else {
    const m = line.match(/^(.+?)[,،]?\s*([\u0600-\u06FF].*)$/);
    if (m && /[A-Za-z]/.test(m[1])) parts = [m[1], m[2]];
    else if (line.includes(" - ")) parts = line.split(" - ");
    else if ((line.match(/,/g) || []).length === 1) parts = line.split(",");
  }
  if (!parts) return null;
  parts = parts.map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  return { text: parts[0], meaning: parts[1], example: parts[2] || "" };
}
$("#btn-bulk").addEventListener("click", () => {
  const lines = $("#bulk-text").value.split("\n").map((l) => l.trim()).filter(Boolean);
  let added = 0, queued = 0, skipped = 0;
  for (const line of lines) {
    const parsed = parseBulkLine(line);
    if (!parsed) { skipped++; continue; }
    const r = addCustom(parsed.text, parsed.meaning, parsed.example, S.settings.level);
    if (r.existing) queued++; else added++;
  }
  $("#bulk-msg").textContent = `اتضاف ${added} عنصر جديد` +
    (queued ? `، و${queued} موجود أصلًا اتضاف لجلستك الجاية` : "") +
    (skipped ? `، واتخطى ${skipped} (ناقص معنى).` : ".");
  if (added || queued) $("#bulk-text").value = "";
});

/* ---------- tracker ---------- */
function renderTracker() {
  const total = totalReviews();
  const correct = Object.values(S.activity).reduce((a, x) => a + x.correct, 0);
  $("#tr-streak").textContent = streak();
  $("#tr-xp").textContent = S.xp;
  $("#tr-accuracy").textContent = total ? Math.round((100 * correct) / total) + "%" : "—";
  $("#tr-total").textContent = total;
  // heatmap: last 84 days, columns = weeks
  const cells = [];
  for (let i = 83; i >= 0; i--) {
    const d = addDays(todayStr(), -i);
    const a = S.activity[d];
    const r = a?.reviews || 0;
    const frozen = !!(a && a.frozen && r === 0);
    const lvl = frozen ? "frozen" : r === 0 ? "" : r < 5 ? "l1" : r < 15 ? "l2" : r < 30 ? "l3" : "l4";
    const label = frozen ? `${d}: تجميد سلسلة ❄️` : `${d}: ${r} مراجعة`;
    cells.push(`<div class="heat ${lvl}" role="img" aria-label="${label}" title="${label}"></div>`);
  }
  $("#heatmap").innerHTML = cells.join("");
  const month = todayStr().slice(0, 7);
  $("#freeze-hint").textContent = S.freezeUsed[month]
    ? "استخدمت تجميد السلسلة بتاع الشهر ده ❄️"
    : "عندك تجميد سلسلة واحد الشهر ده لو فاتك يوم ❄️";
  $("#level-bars").innerHTML = LEVELS.map((lv) => {
    const cards = CATALOG.filter((c) => c.level === lv && c.kind === "word");
    const done = cards.filter((c) => prog(c.id)).length;
    const pct = cards.length ? (100 * done) / cards.length : 0;
    return `<div class="level-bar-row"><span class="lv">${lv}</span>
      <div class="progress-line"><div style="width:${pct}%"></div></div>
      <span class="num" dir="ltr">${done} / ${cards.length}</span></div>`;
  }).join("");
  $("#ach-grid").innerHTML = ACHIEVEMENTS.map(([id, icon, name, desc]) => `
    <div class="ach ${S.achievements[id] ? "unlocked" : ""}">
      <div class="icon">${icon}</div><strong>${name}</strong><span>${desc}</span>
    </div>`).join("");
  const hardest = Object.entries(S.progress)
    .filter(([, p]) => p.lapses > 0)
    .sort((a, b) => b[1].lapses - a[1].lapses).slice(0, 10)
    .map(([id, p]) => ({ c: cardById(id), p })).filter((x) => x.c);
  if (hardest.length) {
    $("#hardest-list").innerHTML = hardest.map(({ c, p }) => `
      <div class="lib-item" data-id="${c.id}" role="button" tabindex="0" aria-label="${esc(c.text)}">
        <div><div class="lib-word">${esc(c.text)}</div><div class="lib-meaning">${esc(c.meaning || "")}</div></div>
        <div class="lib-side"><span class="tag">نسيتها <bdi>${p.lapses}</bdi> مرة</span></div>
      </div>`).join("");
    document.querySelectorAll("#hardest-list .lib-item").forEach((el) => {
      el.addEventListener("click", () => openDetail(el.dataset.id));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(el.dataset.id); }
      });
    });
  }
}

/* ---------- settings ---------- */
/* ---------- theme (dark by default, saved per device) ---------- */
const THEME_KEY = "oxford-words-theme";
function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* private mode */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === "light" ? "#f4f6fa" : "#060e1c";
  const sel = $("#set-theme");
  if (sel) sel.value = theme;
}
$("#set-theme").addEventListener("change", (e) => applyTheme(e.target.value));

function renderSettings() {
  $("#set-theme").value = currentTheme();
  $("#set-cap").value = String(S.settings.cap);
  $("#set-rate").value = String(S.settings.rate);
  $("#set-autoplay").checked = !!S.settings.autoplay;
  $("#set-mix").checked = !!S.settings.mix;
}
$("#set-cap").addEventListener("change", (e) => { S.settings.cap = +e.target.value; save(); });
$("#set-rate").addEventListener("change", (e) => { S.settings.rate = +e.target.value; save(); });
$("#set-autoplay").addEventListener("change", (e) => { S.settings.autoplay = e.target.checked; save(); });
$("#set-mix").addEventListener("change", (e) => { S.settings.mix = e.target.checked; save(); });

$("#btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(S, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "kalimora-backup.json";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  let clean;
  try {
    clean = sanitizeState(JSON.parse(await file.text()), true);
    if (!clean) throw new Error("bad");
  } catch (err) {
    $("#data-msg").textContent = "❌ الملف ده مش نسخة احتياطية صالحة من Kalimora، وتقدمك الحالي زي ما هو ما اتلمسش.";
    return;
  }
  const cards = Object.keys(clean.progress).length;
  if (!confirm(`النسخة دي فيها تقدم ${cards} كارت و${clean.custom.length} كلمة خاصة. الاستيراد هيستبدل تقدمك الحالي كله. متأكد؟`)) {
    $("#data-msg").textContent = "اتلغى الاستيراد، وتقدمك الحالي زي ما هو.";
    return;
  }
  // Automatic safety copy of the current state before replacing it.
  try { localStorage.setItem(LS_KEY + "-preimport-backup", JSON.stringify(S)); } catch (_) {}
  const owner = S.ownerUid;
  S = clean;
  S.ownerUid = owner; // importing a backup never changes account ownership
  save();
  $("#data-msg").textContent = "تم الاستيراد ✅ وقبلها حفظنا نسخة تلقائية من تقدمك السابق على الجهاز احتياطيًا.";
  renderHome();
  if (!$("#view-settings").hidden) renderSettings();
});

/* ---------- placement ---------- */
let placement = null;
$("#btn-placement").addEventListener("click", () => {
  const picks = [];
  for (const lv of LEVELS.slice(0, 5)) {
    const pool = CATALOG.filter((c) => c.kind === "word" && c.level === lv)
      .sort((a, b) => a.rank - b.rank);
    const step = Math.max(1, Math.floor(pool.length / 5));
    for (let i = 0; i < 5 && i * step < pool.length; i++) picks.push(pool[i * step]);
  }
  placement = { picks, idx: 0, known: {}, verify: false };
  openModal("placement-modal");
  renderPlacement();
});
function renderPlacement() {
  const body = $("#placement-body");
  if (placement.idx >= placement.picks.length) {
    // suggest highest level where >=60% known, focus = next level
    let suggested = "A1";
    for (const lv of LEVELS.slice(0, 5)) {
      const items = placement.picks.filter((c) => c.level === lv);
      const known = items.filter((c) => placement.known[c.id]).length;
      // Ceiling is C2: knowing most C1 words suggests starting beyond C1.
      if (items.length && known / items.length >= 0.6) suggested = LEVELS[Math.min(LEVELS.indexOf(lv) + 1, 5)];
    }
    body.innerHTML = `<p class="hint">نتيجتك التقريبية: ابدأ من مستوى <strong>${suggested}</strong>.
      هنعلّم الكلمات اللي قلت إنك عارفها عشان ما تظهرش في مراجعاتك.</p>
      <div class="row">
        <button class="btn btn-primary" id="pl-apply">تمام، ابدأ من ${suggested}</button>
        <button class="btn btn-ghost" id="pl-close">اقفل</button>
      </div>`;
    $("#pl-close").addEventListener("click", () => closeModal("placement-modal"));
    $("#pl-apply").addEventListener("click", () => {
      for (const c of placement.picks) {
        if (placement.known[c.id] && !prog(c.id)) {
          // Known from placement: skipped, but not counted as mastered.
          S.progress[c.id] = { stage: 0, due: null, lapses: 0, seen: 1, known: true, lastCounted: null };
        }
      }
      S.settings.level = suggested;
      save();
      closeModal("placement-modal");
      toast(`مستوى التركيز بقى ${suggested} 🎯`);
      renderHome();
    });
    return;
  }
  const c = placement.picks[placement.idx];
  if (placement.verify) {
    // Show the meaning so "عارفها" is verified, not just self-reported.
    body.innerHTML = `
      <p class="hint" style="text-align:center"><bdi>${placement.idx + 1} / ${placement.picks.length}</bdi></p>
      <div class="placement-word">${esc(c.text)}</div>
      <div class="card-meaning" style="text-align:center">${esc(c.meaning || "—")}</div>
      <p class="hint" style="text-align:center">ده المعنى اللي كنت فاكره فعلًا؟</p>
      <div class="row">
        <button class="btn btn-primary" id="pl-confirm" style="flex:1">أيوه، كنت عارفها</button>
        <button class="btn btn-ghost" id="pl-deny" style="flex:1">لا، ماكنتش عارفها</button>
      </div>`;
    $("#pl-confirm").addEventListener("click", () => {
      placement.known[c.id] = true; placement.verify = false; placement.idx++; renderPlacement();
    });
    $("#pl-deny").addEventListener("click", () => {
      placement.verify = false; placement.idx++; renderPlacement();
    });
    return;
  }
  body.innerHTML = `
    <p class="hint" style="text-align:center"><bdi>${placement.idx + 1} / ${placement.picks.length}</bdi></p>
    <div class="placement-word">${esc(c.text)}</div>
    <div class="row">
      <button class="btn btn-primary" id="pl-known" style="flex:1">عارف معناها</button>
      <button class="btn btn-ghost" id="pl-unknown" style="flex:1">مش عارفها</button>
    </div>
    <div class="row" style="margin-top:.6rem">
      <button class="btn btn-ghost" id="pl-cancel" style="flex:1">إلغاء الاختبار</button>
    </div>`;
  $("#pl-known").addEventListener("click", () => { placement.verify = true; renderPlacement(); });
  $("#pl-unknown").addEventListener("click", () => { placement.idx++; renderPlacement(); });
  $("#pl-cancel").addEventListener("click", () => closeModal("placement-modal"));
}

/* ---------- bridge for auth.js (Google sign-in + cloud sync) ---------- */
window.OW_APP = {
  getState: () => S,
  getOwner: () => S.ownerUid || null,
  setOwner: (uid) => { if (S.ownerUid !== uid) { S.ownerUid = uid; save(); } },
  // Wipe local progress (sign-out / different account on this browser) so
  // the next person never inherits it. Settings and theme stay.
  resetLocal: () => {
    const settings = S.settings;
    S = defaultState();
    S.settings = settings;
    session = null;
    save();
    renderHome();
    if (!$("#view-settings").hidden) renderSettings();
    if (!$("#view-tracker").hidden) renderTracker();
  },
  // Replace local state with the cloud copy (auth.js decides when this is safe).
  setState: (next) => {
    const clean = sanitizeState(next, false) || defaultState();
    clean.ownerUid = S.ownerUid;
    S = clean;
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* warned on next save */ }
    renderHome();
    if (!$("#view-settings").hidden) renderSettings();
    if (!$("#view-tracker").hidden) renderTracker();
  },
  toast,
  showHome: () => show("home"),
};

/* ---------- init ---------- */
if ("speechSynthesis" in window) speechSynthesis.getVoices();
applyTheme(currentTheme());
renderHome();
