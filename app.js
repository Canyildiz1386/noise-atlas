/* Noise Atlas — static, no build step.
   - Paints instantly from localStorage, then revalidates data/genres.json.
   - Search is an in-memory index (no network per keystroke).
   - History, favorites and settings live in localStorage.                */

const DATA_URL = "data/genres.json";
const CACHE_KEY = "noise-atlas:data:v1";       // raw JSON text of last good fetch
const HIST_KEY = "noise-atlas:history:v1";
const FAV_KEY = "noise-atlas:favorites:v1";
const PREFS_KEY = "noise-atlas:prefs:v1";
const HIST_MAX = 200;
const PAGE = 240;                               // cards per render batch

const $ = (id) => document.getElementById(id);
const els = {
  q: $("q"), grid: $("grid"), empty: $("empty"), emptyQ: $("empty-q"),
  stats: $("stats"), letters: $("letters"), random: $("random"),
  drawer: $("drawer"), toggleDrawer: $("toggle-drawer"), list: $("list"), clearTab: $("clear-tab"),
  play: $("play"), playIcon: $("play-icon"), seek: $("seek"), tNow: $("t-now"), tEnd: $("t-end"),
  npTitle: $("np-title"), npSub: $("np-sub"), npDot: $("np-dot"),
  fav: $("fav"), open: $("open"), audio: $("audio"), toast: $("toast"), sentinel: $("sentinel"),
};

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
    catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota / private mode */ } },
};

const state = {
  all: [],            // hydrated genres
  byName: new Map(),
  view: [],           // filtered + sorted
  shown: 0,
  q: "",
  sort: store.get(PREFS_KEY, {}).sort || "popular",
  letter: "",
  current: null,      // genre object
  tab: "history",
  history: store.get(HIST_KEY, []),     // [{n, t}]
  favorites: store.get(FAV_KEY, []),    // [name]
  minSize: 0, maxSize: 1, meta: "",
};

/* ---------- data ---------- */
function hydrate(payload) {
  const f = payload.fields;
  const idx = Object.fromEntries(f.map((k, i) => [k, i]));
  const rows = payload.genres.map((r, i) => {
    const g = {
      n: r[idx.name], c: r[idx.color], s: r[idx.size], p: r[idx.playlist],
      a: r[idx.artist], t: r[idx.track], u: r[idx.preview], i,
    };
    g.k = `${g.n} ${g.a} ${g.t}`.toLowerCase();
    return g;
  });
  return rows;
}

function applyPayload(text, { fromCache }) {
  const payload = JSON.parse(text);
  state.all = hydrate(payload);
  state.byName = new Map(state.all.map((g) => [g.n, g]));
  const sizes = state.all.map((g) => g.s);
  state.minSize = Math.min(...sizes);
  state.maxSize = Math.max(...sizes);
  state.version = payload.version;
  state.meta = `${payload.count.toLocaleString()} genres · data ${payload.version}` +
    (fromCache ? " · from cache" : "");
  refresh();
  renderLetters();
}

async function loadData() {
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached) {
    try { applyPayload(cached, { fromCache: true }); } catch { localStorage.removeItem(CACHE_KEY); }
  }
  try {
    const res = await fetch(DATA_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(res.status);
    const text = await res.text();
    if (text !== cached) {
      applyPayload(text, { fromCache: false });
      try {
        localStorage.removeItem(CACHE_KEY);
        localStorage.setItem(CACHE_KEY, text);
      } catch { /* over quota: the app still works, just without a cache */ }
    } else if (!state.all.length) {
      applyPayload(text, { fromCache: false });
    } else if (state.meta.endsWith(" · from cache")) {
      state.meta = state.meta.replace(" · from cache", "");
      refresh();                       // cache confirmed fresh: drop the badge
    }
  } catch (err) {
    if (!state.all.length) {
      els.stats.textContent = "Could not load genres. Check your connection and reload.";
    }
  }
}

/* ---------- search & sort ---------- */
function score(g, q) {
  const n = g.n.toLowerCase();
  if (n === q) return 100;
  if (n.startsWith(q)) return 60;
  if (n.split(" ").some((w) => w.startsWith(q))) return 40;
  if (n.includes(q)) return 20;
  return 0;
}

function refresh() {
  const q = state.q.trim().toLowerCase();
  let list = state.all;

  if (state.letter) {
    list = list.filter((g) => {
      const c = g.n[0].toLowerCase();
      return state.letter === "#" ? !/[a-z]/.test(c) : c === state.letter;
    });
  }

  if (q) {
    const terms = q.split(/\s+/);
    list = list.filter((g) => terms.every((t) => g.k.includes(t)));
    list = list
      .map((g) => ({ g, s: score(g, q) }))
      .sort((a, b) => b.s - a.s || b.g.s - a.g.s)
      .map((x) => x.g);
  } else if (state.sort === "az") {
    list = list.slice().sort((a, b) => a.n.localeCompare(b.n));
  } else if (state.letter) {
    list = list.slice().sort((a, b) => b.s - a.s);
  }

  state.view = list;
  els.stats.textContent = q || state.letter
    ? `${list.length.toLocaleString()} matches · ${state.meta}`
    : state.meta;
  renderGrid(true);
}

/* ---------- rendering ---------- */
function sizeToRem(s) {
  const t = (s - state.minSize) / (state.maxSize - state.minSize || 1);
  return (0.82 + t * 0.9).toFixed(3);
}

function highlight(name, q) {
  if (!q) return document.createTextNode(name);
  const frag = document.createDocumentFragment();
  const i = name.toLowerCase().indexOf(q.trim().toLowerCase().split(/\s+/)[0]);
  if (i < 0) return document.createTextNode(name);
  const len = q.trim().split(/\s+/)[0].length;
  frag.append(name.slice(0, i));
  const m = document.createElement("mark");
  m.textContent = name.slice(i, i + len);
  frag.append(m, name.slice(i + len));
  return frag;
}

function card(g) {
  const b = document.createElement("button");
  b.className = "g";
  b.dataset.name = g.n;
  b.style.setProperty("--c", g.c);
  b.style.fontSize = `${sizeToRem(g.s)}rem`;
  b.title = g.a ? `e.g. ${g.a} — “${g.t}”` : g.n;
  b.append(highlight(g.n, state.q));
  if (state.favorites.includes(g.n)) b.classList.add("fav");
  if (state.current && state.current.n === g.n) b.classList.add("playing");
  b.addEventListener("click", () => choose(g, { play: true }));
  return b;
}

function renderGrid(reset) {
  if (reset) {
    els.grid.textContent = "";
    state.shown = 0;
  }
  const total = state.view.length;
  els.empty.hidden = total !== 0;
  els.emptyQ.textContent = state.q ? `“${state.q}”` : "";
  if (!total) return;

  const end = Math.min(total, state.shown + PAGE);
  const frag = document.createDocumentFragment();
  for (let i = state.shown; i < end; i++) frag.append(card(state.view[i]));
  els.grid.append(frag);
  state.shown = end;
}

function renderLetters() {
  const letters = ["#", ..."abcdefghijklmnopqrstuvwxyz".split("")];
  const present = new Set(state.all.map((g) => (/[a-z]/i.test(g.n[0]) ? g.n[0].toLowerCase() : "#")));
  els.letters.textContent = "";
  for (const L of letters) {
    if (!present.has(L)) continue;
    const b = document.createElement("button");
    b.textContent = L;
    b.setAttribute("aria-pressed", String(state.letter === L));
    if (state.letter === L) b.classList.add("on");
    b.addEventListener("click", () => {
      state.letter = state.letter === L ? "" : L;
      renderLetters();
      refresh();
    });
    els.letters.append(b);
  }
}

// Infinite scroll: render the next batch when the sentinel scrolls into view.
const io = new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && state.shown < state.view.length) renderGrid(false);
}, { rootMargin: "800px 0px" });
io.observe(els.sentinel);

/* ---------- playback ---------- */
function fmt(sec) {
  if (!isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function setPlayingUI(on) {
  els.playIcon.innerHTML = on
    ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>'
    : '<path d="M8 5v14l11-7z"/>';
  els.play.setAttribute("aria-label", on ? "Pause" : "Play");
  els.npDot.classList.toggle("on", on);
  document.querySelectorAll(".g.playing").forEach((n) => n.classList.remove("playing"));
  if (on && state.current) {
    const el = els.grid.querySelector(`[data-name="${CSS.escape(state.current.n)}"]`);
    if (el) el.classList.add("playing");
  }
}

function choose(g, { play }) {
  state.current = g;
  pushHistory(g.n);
  els.npDot.style.setProperty("--c", g.c);
  els.npTitle.textContent = g.n;
  els.npSub.textContent = g.a ? `${g.a} — ${g.t}` : "No sample preview for this genre";
  els.play.disabled = !g.u;
  els.open.hidden = !g.p;
  if (g.p) els.open.href = `https://open.spotify.com/playlist/${g.p}`;
  updateFavButton();
  renderFavMarks();

  if (play && g.u) {
    if (els.audio.src !== g.u) { els.audio.src = g.u; els.seek.value = 0; }
    els.audio.play().catch(() => toast("Preview unavailable right now"));
  } else if (play) {
    toast("No preview for this genre — open its playlist instead");
  }
  if (state.tab === "history" && !els.drawer.hidden) renderDrawer();
}

function togglePlay() {
  if (!state.current) { randomGenre(); return; }
  if (els.audio.paused) {
    if (!state.current.u) return toast("No preview for this genre");
    if (!els.audio.src || els.audio.src !== state.current.u) els.audio.src = state.current.u;
    els.audio.play().catch(() => toast("Preview unavailable right now"));
  } else {
    els.audio.pause();
  }
}

els.audio.addEventListener("play", () => setPlayingUI(true));
els.audio.addEventListener("pause", () => setPlayingUI(false));
els.audio.addEventListener("ended", () => setPlayingUI(false));
els.audio.addEventListener("loadedmetadata", () => { els.tEnd.textContent = fmt(els.audio.duration); });
els.audio.addEventListener("timeupdate", () => {
  const d = els.audio.duration || 0;
  els.tNow.textContent = fmt(els.audio.currentTime);
  if (d) els.seek.value = (els.audio.currentTime / d) * 100;
});
els.seek.addEventListener("input", () => {
  const d = els.audio.duration;
  if (d) els.audio.currentTime = (els.seek.value / 100) * d;
});
els.play.addEventListener("click", togglePlay);

function randomGenre() {
  const pool = state.view.length ? state.view : state.all;
  if (!pool.length) return;
  choose(pool[Math.floor(Math.random() * pool.length)], { play: true });
}
els.random.addEventListener("click", randomGenre);

/* ---------- history & favorites ---------- */
function pushHistory(name) {
  state.history = [{ n: name, t: Date.now() }, ...state.history.filter((h) => h.n !== name)].slice(0, HIST_MAX);
  store.set(HIST_KEY, state.history);
}

function toggleFavorite(name) {
  state.favorites = state.favorites.includes(name)
    ? state.favorites.filter((n) => n !== name)
    : [name, ...state.favorites];
  store.set(FAV_KEY, state.favorites);
  updateFavButton();
  renderFavMarks();
  if (!els.drawer.hidden) renderDrawer();
}

function updateFavButton() {
  const on = !!state.current && state.favorites.includes(state.current.n);
  els.fav.setAttribute("aria-pressed", String(on));
  els.fav.textContent = on ? "★ Saved" : "☆ Save";
  els.fav.disabled = !state.current;
}

function renderFavMarks() {
  els.grid.querySelectorAll(".g").forEach((b) => {
    b.classList.toggle("fav", state.favorites.includes(b.dataset.name));
  });
}

els.fav.addEventListener("click", () => state.current && toggleFavorite(state.current.n));

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function renderDrawer() {
  const items = state.tab === "history"
    ? state.history.map((h) => ({ n: h.n, when: timeAgo(h.t) }))
    : state.favorites.map((n) => ({ n, when: "" }));
  els.list.textContent = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty-note";
    li.textContent = state.tab === "history"
      ? "Genres you open will show up here."
      : "Tap ☆ Save on a genre to keep it here.";
    els.list.append(li);
    return;
  }
  for (const it of items) {
    const g = state.byName.get(it.n);
    if (!g) continue;
    const li = document.createElement("li");
    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.setProperty("--c", g.c);
    const btn = document.createElement("button");
    btn.className = "name";
    btn.innerHTML = "<span></span>";
    btn.firstChild.textContent = g.n;
    btn.addEventListener("click", () => choose(g, { play: true }));
    const when = document.createElement("span");
    when.className = "when";
    when.textContent = it.when;
    const x = document.createElement("button");
    x.className = "x";
    x.setAttribute("aria-label", `Remove ${g.n}`);
    x.textContent = "×";
    x.addEventListener("click", () => {
      if (state.tab === "history") {
        state.history = state.history.filter((h) => h.n !== g.n);
        store.set(HIST_KEY, state.history);
      } else {
        toggleFavorite(g.n);
      }
      renderDrawer();
    });
    li.append(sw, btn, when, x);
    els.list.append(li);
  }
}

els.toggleDrawer.addEventListener("click", () => {
  const open = els.drawer.hidden;
  els.drawer.hidden = !open;
  els.toggleDrawer.setAttribute("aria-expanded", String(open));
  if (open) renderDrawer();
});

document.querySelectorAll(".tabs [data-tab]").forEach((b) => {
  b.addEventListener("click", () => {
    state.tab = b.dataset.tab;
    document.querySelectorAll(".tabs [data-tab]").forEach((x) => {
      const on = x === b;
      x.classList.toggle("on", on);
      x.setAttribute("aria-selected", String(on));
    });
    renderDrawer();
  });
});

els.clearTab.addEventListener("click", () => {
  if (state.tab === "history") {
    state.history = [];
    store.set(HIST_KEY, []);
  } else {
    state.favorites = [];
    store.set(FAV_KEY, []);
    renderFavMarks();
    updateFavButton();
  }
  renderDrawer();
});

/* ---------- controls ---------- */
let qTimer = 0;
els.q.addEventListener("input", () => {
  state.q = els.q.value;
  clearTimeout(qTimer);
  qTimer = setTimeout(refresh, 40); // light debounce; the index is in memory
});
els.q.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && state.view[0]) choose(state.view[0], { play: true });
  if (e.key === "Escape") { els.q.value = ""; state.q = ""; refresh(); els.q.blur(); }
});

document.querySelectorAll(".seg [data-sort]").forEach((b) => {
  b.addEventListener("click", () => {
    state.sort = b.dataset.sort;
    store.set(PREFS_KEY, { sort: state.sort });
    document.querySelectorAll(".seg [data-sort]").forEach((x) => {
      x.classList.toggle("on", x === b);
    });
    refresh();
  });
});
document.querySelector(`.seg [data-sort="${state.sort}"]`)?.click();
document.querySelectorAll(".seg [data-sort]").forEach((x) => x.classList.toggle("on", x.dataset.sort === state.sort));

document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, textarea")) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "/") { e.preventDefault(); els.q.focus(); }
  else if (e.key === " ") { e.preventDefault(); togglePlay(); }
  else if (e.key === "r" || e.key === "R") randomGenre();
  else if (e.key === "f" || e.key === "F") state.current && toggleFavorite(state.current.n);
});

function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { els.toast.hidden = true; }, 2200);
}

/* ---------- boot ---------- */
loadData().then(() => {
  // Restore last played genre (without autoplay) so the player is never empty.
  const last = state.history[0] && state.byName.get(state.history[0].n);
  if (last && !state.current) choose(last, { play: false });
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
