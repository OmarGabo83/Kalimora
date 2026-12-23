"use strict";
/* Oxford Words — public static version.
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
    if (raw) return Object.assign(defaultState(), JSON.parse(raw));
  } catch (e) { /* fresh start */ }
  return defaultState();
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
    updatedAt: 0,           // last local change (ms) — used for cloud sync merge
  };
}
function save() {
  S.updatedAt = Date.now();
  localStorage.setItem(LS_KEY, JSON.stringify(S));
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
function streak() {
  let count = 0;
  let d = todayStr();
  if (!S.activity[d] || S.activity[d].reviews === 0) d = addDays(d, -1); // today not done yet
  while (S.activity[d] && S.activity[d].reviews > 0) { count++; d = addDays(d, -1); }
  return count;
}
function maybeFreeze() {
  // One automatic freeze per month covers a single missed day inside a streak.
  const y = addDays(todayStr(), -1), yy = addDays(todayStr(), -2);
  const month = todayStr().slice(0, 7);
  if ((!S.activity[y] || S.activity[y].reviews === 0) &&
      S.activity[yy] && S.activity[yy].reviews > 0 && !S.freezeUsed[month]) {
    S.activity[y] = { reviews: 1, newCount: 0, xp: 0, correct: 0, frozen: true };
    S.freezeUsed[month] = true;
    save();
    toast("استخدمنا تجميد السلسلة الشهري عشان ما تخسرش أيامك ❄️");
  }
}

/* ---------- speech ---------- */
function speak(text, slow) {
  if (!("speechSynthesis" in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ", "));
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
  $("#pill-streak").textContent = "🔥 " + streak();
  $("#pill-xp").textContent = "⭐ " + S.xp;
  $("#goal-done").textContent = act.newCount;
  $("#goal-total").textContent = "/ " + S.settings.goal + " اليوم";
  const frac = Math.min(1, act.newCount / Math.max(1, S.settings.goal));
  $("#goal-ring").style.strokeDashoffset = String(326.7 * (1 - frac));
  const entries = Object.values(S.progress);
  $("#stat-due").textContent = dueCards().length;
  $("#stat-learned").textContent = entries.filter((p) => !p.known).length;
  $("#stat-mastered").textContent = entries.filter((p) => p.stage >= 5).length;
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
  const resume = S.session && S.session.date === todayStr() && S.session.idx < S.session.queue.length;
  $("#btn-resume").hidden = !resume;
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
    `<button class="kind-tile" data-kind="${k}"><strong>${label}</strong><span>${counts[k] || 0} عنصر</span></button>`).join("");
  document.querySelectorAll(".kind-tile").forEach((t) =>
    t.addEventListener("click", () => { $("#lib-kind").value = t.dataset.kind; show("library"); }));
}
$("#sel-level").addEventListener("change", (e) => { S.settings.level = e.target.value; save(); renderHome(); });
$("#sel-goal").addEventListener("change", (e) => { S.settings.goal = +e.target.value; save(); renderHome(); });

/* ---------- session building ---------- */
function buildQueue() {
  const t = todayStr();
  const due = dueCards()
    .sort((a, b) => (prog(a.id).due < prog(b.id).due ? -1 : 1))
    .slice(0, S.settings.cap);
  const act = activityToday();
  const newQuota = Math.max(0, S.settings.goal - act.newCount);
  const fresh = [];
  // 1) custom words first
  for (const c of customCards()) if (!prog(c.id)) fresh.push(c);
  // 2) focus-level words by frequency rank
  const lvlIdx = LEVELS.indexOf(S.settings.level);
  const words = CATALOG
    .filter((c) => c.kind === "word" && c.level === S.settings.level && !prog(c.id))
    .sort((a, b) => a.rank - b.rank);
  // 3) sprinkle expressions (<= level+1) at ~20%
  const expr = S.settings.mix ? CATALOG
    .filter((c) => c.kind !== "word" && LEVELS.indexOf(c.level) <= lvlIdx + 1 && !prog(c.id))
    .sort((a, b) => a.rank - b.rank) : [];
  let wi = 0, ei = 0;
  while (fresh.length < newQuota && (wi < words.length || ei < expr.length)) {
    if (expr.length && fresh.length % 5 === 4 && ei < expr.length) fresh.push(expr[ei++]);
    else if (wi < words.length) fresh.push(words[wi++]);
    else if (ei < expr.length) fresh.push(expr[ei++]);
  }
  return due.concat(fresh.slice(0, Math.max(newQuota, fresh.filter((c) => c.kind === "custom").length))).map((c) => c.id);
}

/* ---------- study ---------- */
let session = null; // {queue:[ids], idx, mode, revealed, repeats:{}, lastGrade}
function startSession(resume) {
  if (resume && S.session) {
    session = { queue: S.session.queue, idx: S.session.idx, mode: S.session.mode || "recall", repeats: {}, lastGrade: null };
  } else {
    const queue = buildQueue();
    if (!queue.length) { toast("مفيش حاجة مستحقة دلوقتي. ارجع بكرة أو زوّد هدفك اليومي 🎉"); return; }
    session = { queue, idx: 0, mode: "recall", repeats: {}, lastGrade: null };
  }
  setMode(session.mode);
  show("study");
  renderCard();
}
function persistSession() {
  if (session && session.idx < session.queue.length) {
    S.session = { queue: session.queue, idx: session.idx, mode: session.mode, date: todayStr() };
  } else S.session = null;
  save();
}
$("#btn-start").addEventListener("click", () => startSession(false));
$("#btn-resume").addEventListener("click", () => startSession(true));
$("#btn-exit-study").addEventListener("click", () => { persistSession(); show("home"); });

function setMode(mode) {
  session.mode = mode;
  document.querySelectorAll("#mode-row .chip").forEach((c) =>
    c.classList.toggle("active", c.dataset.mode === mode));
}
document.querySelectorAll("#mode-row .chip").forEach((c) =>
  c.addEventListener("click", () => { setMode(c.dataset.mode); renderCard(); }));

function currentCard() { return session ? cardById(session.queue[session.idx]) : null; }

function renderCard() {
  const card = currentCard();
  const box = $("#flashcard");
  $("#grade-row").hidden = true;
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
      <p class="hint">اكتب الكلمة أو التعبير بالإنجليزي:</p>
      <input class="type-input" id="type-input" dir="ltr" autocomplete="off" placeholder="type here…">
      <button class="btn btn-primary reveal-btn" id="btn-check">اتأكد</button>
      <div id="reveal-zone"></div>`;
  } else if (session.mode === "cloze") {
    const ex = card.example || "";
    const blanked = blankExample(card);
    body = `${meta}
      <div class="card-example" style="font-size:1.2rem">${esc(blanked || "—")}</div>
      <p class="hint">إيه الكلمة الناقصة؟ معناها: ${esc(card.meaning || "")}</p>
      <input class="type-input" id="type-input" dir="ltr" autocomplete="off" placeholder="type here…">
      <button class="btn btn-primary reveal-btn" id="btn-check">اتأكد</button>
      <div id="reveal-zone"></div>`;
    if (!ex) body = `${meta}<div class="card-word">${esc(card.text)}</div>${speakRow}
      <p class="hint">مفيش مثال للكارت ده، هنشتغل استرجاع عادي.</p>
      <button class="btn btn-primary reveal-btn" id="btn-reveal">اكشف المعنى</button><div id="reveal-zone"></div>`;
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
      if (b.dataset.speak === "word") speak(card.text);
      else if (b.dataset.speak === "slow") speak(card.text, true);
      else speak(card.example);
    }));
  const revealBtn = $("#btn-reveal");
  if (revealBtn) revealBtn.addEventListener("click", () => reveal(card));
  const checkBtn = $("#btn-check");
  if (checkBtn) {
    const submit = () => {
      const val = ($("#type-input").value || "").trim().toLowerCase().replace(/\s+/g, " ");
      const target = card.text.toLowerCase().replace(/\s*\/.*$/, "").trim();
      const ok = val === target || val === card.text.toLowerCase();
      reveal(card, ok);
    };
    checkBtn.addEventListener("click", submit);
    $("#type-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    $("#type-input").focus();
  }
  if (S.settings.autoplay && session.mode === "recall") speak(card.text);
  if (session.mode === "dictation") speak(card.text);
}

function blankExample(card) {
  if (!card.example) return "";
  const head = card.text.split("/")[0].trim();
  const re = new RegExp(head.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  return re.test(card.example) ? card.example.replace(re, "_____") : card.example + " (_____)" ;
}

function reveal(card, typedOk) {
  if (session.revealed) return;
  session.revealed = true;
  const zone = $("#reveal-zone");
  const fb = typedOk === undefined ? "" :
    typedOk ? `<p class="feedback ok">صح ✅</p>` : `<p class="feedback bad">مش بالظبط — الإجابة تحت 👇</p>`;
  zone.innerHTML = `${fb}
    <div class="card-word ${card.text.length > 18 ? "small" : ""}">${esc(card.text)}</div>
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
  speak(card.text);
}

document.querySelectorAll("#grade-row .btn").forEach((b) =>
  b.addEventListener("click", () => grade(b.dataset.grade)));

function grade(g) {
  const card = currentCard();
  if (!card) return;
  const t = todayStr();
  const prev = prog(card.id) ? JSON.parse(JSON.stringify(prog(card.id))) : null;
  const p = prog(card.id) || { stage: 0, due: null, lapses: 0, seen: 0, known: false, lastCounted: null };
  const isNew = !prev;
  // honest counters: count once per card per day
  const counted = p.lastCounted !== t;
  if (g === "forgot") {
    p.stage = 0; p.lapses++; p.due = addDays(t, 1);
  } else if (g === "hard") {
    p.due = addDays(t, INTERVALS[Math.min(p.stage, INTERVALS.length - 1)]);
  } else if (g === "good") {
    p.stage = Math.min(p.stage + 1, INTERVALS.length - 1);
    p.due = addDays(t, INTERVALS[p.stage]);
  } else { // easy
    p.stage = Math.min(p.stage + 2, INTERVALS.length - 1);
    p.due = addDays(t, INTERVALS[p.stage]);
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
  session.lastGrade = { id: card.id, prev, xpBefore: S.xp };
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
  const card = currentCard();
  if (!card) return;
  const prev = prog(card.id) ? JSON.parse(JSON.stringify(prog(card.id))) : null;
  S.progress[card.id] = Object.assign({}, prev, { known: true, stage: 5, due: null, seen: (prev?.seen || 0) + 1 });
  session.lastGrade = { id: card.id, prev, xpBefore: S.xp };
  session.idx++;
  persistSession();
  toast("تمام، هنعديها ومش هتظهر في مراجعاتك.");
  renderCard();
});

$("#btn-undo").addEventListener("click", () => {
  if (!session.lastGrade) return;
  const { id, prev } = session.lastGrade;
  if (prev) S.progress[id] = prev; else delete S.progress[id];
  session.lastGrade = null;
  session.idx = Math.max(0, session.idx - 1);
  persistSession();
  renderCard();
});

function finishSession() {
  session = null; S.session = null; save();
  const act = activityToday();
  $("#flashcard").innerHTML = `<div style="font-size:3rem">🎉</div>
    <h2>خلصت جلسة النهاردة!</h2>
    <p class="hint">راجعت ${act.reviews} كارت النهاردة، منهم ${act.newCount} جديد، وكسبت ${act.xp} نقطة خبرة. سلسلتك دلوقتي ${streak()} يوم 🔥</p>
    <button class="btn btn-primary" onclick="document.querySelector('[data-view=home]').click()">ارجع للرئيسية</button>`;
  $("#grade-row").hidden = true;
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
function masteredCount() { return Object.values(S.progress).filter((p) => p.stage >= 5).length; }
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
  const q = ($("#lib-search").value || "").trim().toLowerCase();
  const lv = $("#lib-level").value, kind = $("#lib-kind").value;
  return allCards().filter((c) =>
    (!lv || c.level === lv) &&
    (!kind || c.kind === kind) &&
    (!q || c.text.toLowerCase().includes(q) || (c.meaning || "").includes(q))
  ).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.rank - b.rank || a.text.localeCompare(b.text));
}
function statusDot(c) {
  const p = prog(c.id);
  if (!p) return `<span class="dot" title="لسه ما بدأتهاش"></span>`;
  if (p.known) return `<span class="dot mastered" title="عارفها"></span>`;
  if (p.stage >= 5) return `<span class="dot mastered" title="أتقنتها"></span>`;
  if (p.stage >= 2) return `<span class="dot review" title="في المراجعة"></span>`;
  return `<span class="dot learning" title="بتتعلمها"></span>`;
}
function renderLibrary(reset) {
  if (reset) libShown = 60;
  const list = libFiltered();
  $("#lib-count").textContent = `${list.length} عنصر` + (list.length > libShown ? ` — عارض أول ${libShown}` : "");
  $("#lib-list").innerHTML = list.slice(0, libShown).map((c) => `
    <div class="lib-item" data-id="${c.id}">
      <div><div class="lib-word">${esc(c.text)}</div><div class="lib-meaning">${esc(c.meaning || "")}</div></div>
      <div class="lib-side"><span class="tag">${esc(c.level)}</span>${statusDot(c)}</div>
    </div>`).join("");
  $("#btn-lib-more").hidden = list.length <= libShown;
  document.querySelectorAll(".lib-item").forEach((el) =>
    el.addEventListener("click", () => openDetail(el.dataset.id)));
}
["lib-search", "lib-level", "lib-kind"].forEach((id) =>
  document.getElementById(id).addEventListener("input", () => renderLibrary(true)));
$("#btn-lib-more").addEventListener("click", () => { libShown += 60; renderLibrary(false); });

function openDetail(id) {
  const c = cardById(id);
  if (!c) return;
  const p = prog(id);
  $("#detail-body").innerHTML = `
    <div class="card-meta"><span class="tag gold">${esc(c.level)}${c.level === "C2" ? " · بعد Oxford" : ""}</span>
    <span class="tag">${esc(KIND_LABEL[c.kind] || c.kind)}</span>${c.pos ? `<span class="tag">${esc(c.pos)}</span>` : ""}</div>
    <div class="card-word ${c.text.length > 18 ? "small" : ""}" style="text-align:center;margin:.6rem 0">${esc(c.text)}</div>
    <div class="card-meaning" style="text-align:center">${esc(c.meaning || "—")}</div>
    ${c.example ? `<p class="card-example" style="text-align:center">${esc(c.example)}</p>` : ""}
    <p class="hint" style="text-align:center">${p ? (p.known ? "معلّمة إنك عارفها" : `مرحلة المراجعة ${p.stage + 1} · المراجعة الجاية ${p.due || "—"} · نسيتها ${p.lapses} مرة`) : "لسه ما بدأتهاش"}</p>
    <div class="speak-row">
      <button class="speak-btn" id="dt-word">🔊 الكلمة</button>
      ${c.example ? `<button class="speak-btn" id="dt-ex">🔊 المثال</button>` : ""}
      <button class="btn btn-primary" id="dt-study">ادرسها دلوقتي</button>
      <button class="btn btn-ghost" id="dt-close">اقفل</button>
    </div>`;
  $("#detail-modal").hidden = false;
  $("#dt-word").addEventListener("click", () => speak(c.text));
  const ex = $("#dt-ex"); if (ex) ex.addEventListener("click", () => speak(c.example));
  $("#dt-close").addEventListener("click", () => ($("#detail-modal").hidden = true));
  $("#dt-study").addEventListener("click", () => {
    $("#detail-modal").hidden = true;
    session = { queue: [id], idx: 0, mode: "recall", repeats: {}, lastGrade: null };
    setMode("recall"); show("study"); renderCard();
  });
}
$("#detail-modal").addEventListener("click", (e) => { if (e.target.id === "detail-modal") e.target.hidden = true; });

/* ---------- add custom ---------- */
function addCustom(text, meaning, example, level) {
  const norm = text.trim().toLowerCase();
  const existing = allCards().find((c) => c.text.toLowerCase() === norm);
  if (existing) return { existing };
  const id = "c" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  S.custom.push({ id, text: text.trim(), meaning: meaning.trim(), example: (example || "").trim(), level });
  save();
  return { id };
}
$("#add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const r = addCustom($("#add-text").value, $("#add-meaning").value, $("#add-example").value, $("#add-level").value);
  if (r.existing) {
    $("#add-msg").textContent = "دي موجودة أصلًا في المكتبة — فتحتها لك.";
    openDetail(r.existing.id);
  } else {
    $("#add-msg").textContent = "اتضافت ✅ وهتقابلك أول حاجة في جلسة النهاردة.";
    e.target.reset(); $("#add-level").value = "B1";
  }
});
$("#btn-bulk").addEventListener("click", () => {
  const lines = $("#bulk-text").value.split("\n").map((l) => l.trim()).filter(Boolean);
  let added = 0, skipped = 0;
  for (const line of lines) {
    const parts = line.split(/[\t,،]/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) { skipped++; continue; }
    const r = addCustom(parts[0], parts[1], parts[2] || "", S.settings.level);
    if (r.existing) skipped++; else added++;
  }
  $("#bulk-msg").textContent = `اتضاف ${added} عنصر` + (skipped ? `، واتخطى ${skipped} (موجود أو ناقص معنى).` : ".");
  if (added) $("#bulk-text").value = "";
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
    const r = S.activity[d]?.reviews || 0;
    const lvl = r === 0 ? "" : r < 5 ? "l1" : r < 15 ? "l2" : r < 30 ? "l3" : "l4";
    cells.push(`<div class="heat ${lvl}" title="${d}: ${r} مراجعة"></div>`);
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
      <span class="num">${done} / ${cards.length}</span></div>`;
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
      <div class="lib-item" data-id="${c.id}">
        <div><div class="lib-word">${esc(c.text)}</div><div class="lib-meaning">${esc(c.meaning || "")}</div></div>
        <div class="lib-side"><span class="tag">نسيتها ${p.lapses} مرة</span></div>
      </div>`).join("");
    document.querySelectorAll("#hardest-list .lib-item").forEach((el) =>
      el.addEventListener("click", () => openDetail(el.dataset.id)));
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
  a.download = "oxford-words-backup.json";
  a.click();
  URL.revokeObjectURL(a.href);
});
$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== "object" || !("progress" in data)) throw new Error("bad");
    S = Object.assign(defaultState(), data);
    save();
    $("#data-msg").textContent = "تم الاستيراد ✅ تقدمك رجع زي ما كان.";
    renderHome();
  } catch (err) {
    $("#data-msg").textContent = "الملف ده مش نسخة احتياطية صالحة من Oxford Words.";
  }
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
  placement = { picks, idx: 0, known: {} };
  $("#placement-modal").hidden = false;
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
      if (items.length && known / items.length >= 0.6) suggested = LEVELS[Math.min(LEVELS.indexOf(lv) + 1, 4)];
    }
    body.innerHTML = `<p class="hint">نتيجتك التقريبية: ابدأ من مستوى <strong>${suggested}</strong>.
      هنعلّم الكلمات اللي قلت إنك عارفها عشان ما تظهرش في مراجعاتك.</p>
      <div class="row">
        <button class="btn btn-primary" id="pl-apply">تمام، ابدأ من ${suggested}</button>
        <button class="btn btn-ghost" id="pl-close">اقفل</button>
      </div>`;
    $("#pl-close").addEventListener("click", () => ($("#placement-modal").hidden = true));
    $("#pl-apply").addEventListener("click", () => {
      for (const c of placement.picks) {
        if (placement.known[c.id] && !prog(c.id)) {
          S.progress[c.id] = { stage: 5, due: null, lapses: 0, seen: 1, known: true, lastCounted: null };
        }
      }
      S.settings.level = suggested;
      save();
      $("#placement-modal").hidden = true;
      toast(`مستوى التركيز بقى ${suggested} 🎯`);
      renderHome();
    });
    return;
  }
  const c = placement.picks[placement.idx];
  body.innerHTML = `
    <p class="hint" style="text-align:center">${placement.idx + 1} / ${placement.picks.length}</p>
    <div class="placement-word">${esc(c.text)}</div>
    <div class="row">
      <button class="btn btn-primary" id="pl-known" style="flex:1">عارف معناها</button>
      <button class="btn btn-ghost" id="pl-unknown" style="flex:1">مش عارفها</button>
    </div>`;
  $("#pl-known").addEventListener("click", () => { placement.known[c.id] = true; placement.idx++; renderPlacement(); });
  $("#pl-unknown").addEventListener("click", () => { placement.idx++; renderPlacement(); });
}
$("#placement-modal").addEventListener("click", (e) => { if (e.target.id === "placement-modal") e.target.hidden = true; });

/* ---------- bridge for auth.js (Google sign-in + cloud sync) ---------- */
window.OW_APP = {
  getState: () => S,
  // Replace local state with the cloud copy (auth.js decides when this is safe).
  setState: (next) => {
    S = Object.assign(defaultState(), next);
    localStorage.setItem(LS_KEY, JSON.stringify(S));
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
