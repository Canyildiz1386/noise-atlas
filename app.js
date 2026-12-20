/* Noise Atlas — static, no build step.
   - Paints instantly from localStorage, then revalidates data/genres.json.
   - Search runs on an in-memory index (no network per keystroke).
   - Views: word cloud, treemap, bar chart — all share one filtered list.
   - History, favorites and preferences live in localStorage.               */

const DATA_URL = "data/genres.json";
const CACHE_KEY = "noise-atlas:data:v1";
const HIST_KEY = "noise-atlas:history:v1";
const FAV_KEY = "noise-atlas:favorites:v1";
const PREFS_KEY = "noise-atlas:prefs:v1";
const HIST_MAX = 200;
const CLOUD_PAGE = 240;
const TREE_MAX = 420;
const CHART_MAX = 60;

const $ = (id) => document.getElementById(id);
const els = {
  q: $("q"), stats: $("stats"), letters: $("letters"), random: $("random"), empty: $("empty"), emptyQ: $("empty-q"),
  cloud: $("cloud"), map: $("map"), chart: $("chart"), sentinel: $("sentinel"),
  list: $("list"), clearTab: $("clear-tab"), side: $("side"), np: $("np-art"),
  play: $("play"), playIcon: $("play-icon"), seek: $("seek"), tNow: $("t-now"), tEnd: $("t-end"),
  npTitle: $("np-title"), npSub: $("np-sub"), fav: $("fav"), open: $("open"),
  audio: $("audio"), toast: $("toast"),
};

const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota / private mode */ } },
};

const prefs = store.get(PREFS_KEY, {});
const state = {
  all: [], byName: new Map(), view: [],
  q: "", sort: prefs.sort || "popular", mode: prefs.mode || "cloud", letter: "",
  shown: 0, meta: "", minSize: 0, maxSize: 1,
  current: null, tab: "history",
  history: store.get(HIST_KEY, []),
  favorites: store.get(FAV_KEY, []),
};

/* ---------- data ---------- */
function hydrate(payload) {
  const idx = Object.fromEntries(payload.fields.map((k, i) => [k, i]));
  return payload.genres.map((r) => {
    const g = {
      n: r[idx.name], c: r[idx.color], s: r[idx.size], p: r[idx.playlist],
      a: r[idx.artist], t: r[idx.track], u: r[idx.preview],
    };
    g.k = `${g.n} ${g.a} ${g.t}`.toLowerCase();
    g.w = g.n.toLowerCase().split(/[\s-]+/).filter(Boolean); // words for "related"
    return g;
  });
}

function applyPayload(text, { fromCache }) {
  const payload = JSON.parse(text);
  state.all = hydrate(payload);
  state.byName = new Map(state.all.map((g) => [g.n, g]));
  const sizes = state.all.map((g) => g.s);
  state.minSize = Math.min(...sizes);
  state.maxSize = Math.max(...sizes);
  state.meta = `${payload.count.toLocaleString()} genres · data ${payload.version}` + (fromCache ? " · from cache" : "");
  renderLetters();
  refresh();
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
      try { localStorage.removeItem(CACHE_KEY); localStorage.setItem(CACHE_KEY, text); } catch { /* over quota */ }
    } else if (!state.all.length) {
      applyPayload(text, { fromCache: false });
    } else if (state.meta.endsWith(" · from cache")) {
      state.meta = state.meta.replace(" · from cache", "");
      refresh();
    }
  } catch {
    if (!state.all.length) els.stats.textContent = "Could not load genres. Check your connection and reload.";
  }
}

/* ---------- filter & sort ---------- */
function score(g, q) {
  const n = g.n.toLowerCase();
  if (n === q) return 100;
  if (n.startsWith(q)) return 60;
  if (g.w.some((w) => w.startsWith(q))) return 40;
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
    list = list.map((g) => ({ g, s: score(g, q) })).sort((a, b) => b.s - a.s || b.g.s - a.g.s).map((x) => x.g);
  } else if (state.sort === "az") {
    list = list.slice().sort((a, b) => a.n.localeCompare(b.n));
  }
  state.view = list;
  els.stats.textContent = q || state.letter
    ? `${list.length.toLocaleString()} matches · ${state.meta}`
    : state.meta;
  render(true);
}

/* ---------- views ---------- */
function render(reset) {
  els.empty.hidden = state.view.length !== 0;
  els.emptyQ.textContent = state.q ? `“${state.q}”` : "";
  els.cloud.hidden = state.mode !== "cloud";
  els.map.hidden = state.mode !== "map";
  els.chart.hidden = state.mode !== "chart";
  els.sentinel.hidden = state.mode !== "cloud";
  if (state.mode === "cloud") renderCloud(reset);
  else if (state.mode === "map") renderTreemap();
  else renderChart();
  renderFavMarks();
  renderPlayingMarks();
}

function sizeToRem(s) {
  const t = (s - state.minSize) / (state.maxSize - state.minSize || 1);
  return (0.82 + t * 0.9).toFixed(3);
}

function highlight(name, q) {
  const term = q.trim().toLowerCase().split(/\s+/)[0];
  if (!term) return document.createTextNode(name);
  const i = name.toLowerCase().indexOf(term);
  if (i < 0) return document.createTextNode(name);
  const frag = document.createDocumentFragment();
  const m = document.createElement("mark");
  m.textContent = name.slice(i, i + term.length);
  frag.append(name.slice(0, i), m, name.slice(i + term.length));
  return frag;
}

function cloudCard(g) {
  const b = document.createElement("button");
  b.className = "g";
  b.dataset.name = g.n;
  b.style.setProperty("--c", g.c);
  b.style.fontSize = `${sizeToRem(g.s)}rem`;
  b.title = g.a ? `e.g. ${g.a} — “${g.t}”` : g.n;
  b.append(highlight(g.n, state.q));
  b.addEventListener("click", () => choose(g, { play: true }));
  return b;
}

function renderCloud(reset) {
  if (reset) { els.cloud.textContent = ""; state.shown = 0; }
  const end = Math.min(state.view.length, state.shown + CLOUD_PAGE);
  const frag = document.createDocumentFragment();
  for (let i = state.shown; i < end; i++) frag.append(cloudCard(state.view[i]));
  els.cloud.append(frag);
  state.shown = end;
}

// Squarified-ish binary split: divides weight evenly, alternating direction.
function treeLayout(items, x, y, w, h, horiz, out) {
  if (!items.length) return;
  if (items.length === 1) { out.push({ g: items[0].g, x, y, w, h }); return; }
  const total = items.reduce((s, it) => s + it.wt, 0);
  let acc = 0, i = 0;
  while (i < items.length - 1 && acc + items[i].wt <= total / 2) { acc += items[i].wt; i++; }
  if (i === 0) { acc = items[0].wt; i = 1; }
  const frac = acc / total;
  const first = items.slice(0, i), rest = items.slice(i);
  if (horiz) {
    const w1 = w * frac;
    treeLayout(first, x, y, w1, h, !horiz, out);
    treeLayout(rest, x + w1, y, w - w1, h, !horiz, out);
  } else {
    const h1 = h * frac;
    treeLayout(first, x, y, w, h1, !horiz, out);
    treeLayout(rest, x, y + h1, w, h - h1, !horiz, out);
  }
}

function renderTreemap() {
  const top = state.view.slice(0, TREE_MAX);
  const span = state.maxSize - state.minSize || 1;
  const items = top.map((g) => ({ g, wt: Math.pow((g.s - state.minSize) / span * 0.9 + 0.1, 2) }));
  const boxes = [];
  treeLayout(items, 0, 0, 100, 100, true, boxes);
  const frag = document.createDocumentFragment();
  for (const { g, x, y, w, h } of boxes) {
    const b = document.createElement("button");
    b.className = "tm";
    b.dataset.name = g.n;
    b.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%;--c:${g.c};`;
    b.title = g.a ? `${g.n} — e.g. ${g.a} “${g.t}”` : g.n;
    const label = document.createElement("span");
    label.textContent = g.n;
    b.append(label);
    if (w * h > 60) {
      const sub = document.createElement("small");
      sub.textContent = g.a || "";
      b.append(sub);
    }
    b.style.fontSize = `${Math.max(10, Math.min(18, Math.sqrt(w * h) * 0.9))}px`;
    b.addEventListener("click", () => choose(g, { play: true }));
    frag.append(b);
  }
  els.map.textContent = "";
  els.map.append(frag);
}

function renderChart() {
  const top = state.view.slice(0, CHART_MAX);
  const span = state.maxSize - state.minSize || 1;
  els.chart.textContent = "";
  for (const g of top) {
    const row = document.createElement("button");
    row.className = "bar";
    row.dataset.name = g.n;
    row.style.setProperty("--c", g.c);
    const lbl = document.createElement("span");
    lbl.className = "lbl";
    lbl.textContent = g.n;
    const track = document.createElement("span");
    track.className = "track";
    const fill = document.createElement("span");
    fill.className = "fill";
    track.append(fill);
    const val = document.createElement("span");
    val.className = "val";
    val.textContent = g.s;
    row.append(lbl, track, val);
    row.addEventListener("click", () => choose(g, { play: true }));
    els.chart.append(row);
    requestAnimationFrame(() => { fill.style.width = `${8 + ((g.s - state.minSize) / span) * 92}%`; });
  }
  if (!top.length) return;
}

function renderLetters() {
  const letters = ["#", ..."abcdefghijklmnopqrstuvwxyz"];
  const present = new Set(state.all.map((g) => (/[a-z]/i.test(g.n[0]) ? g.n[0].toLowerCase() : "#")));
  els.letters.textContent = "";
  for (const L of letters) {
    if (!present.has(L)) continue;
    const b = document.createElement("button");
    b.textContent = L;
    if (state.letter === L) b.classList.add("on");
    b.addEventListener("click", () => {
      state.letter = state.letter === L ? "" : L;
      renderLetters();
      refresh();
    });
    els.letters.append(b);
  }
}

// Infinite scroll for the cloud view.
new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && state.mode === "cloud" && state.shown < state.view.length) render(false);
}, { rootMargin: "800px 0px" }).observe(els.sentinel);

function renderFavMarks() {
  document.querySelectorAll("[data-name]").forEach((b) => {
    b.classList.toggle("fav", state.favorites.includes(b.dataset.name));
  });
}

function renderPlayingMarks() {
  const cur = state.current && state.current.n;
  const playing = !els.audio.paused;
  document.querySelectorAll("[data-name]").forEach((b) => {
    const isCur = b.dataset.name === cur;
    b.classList.toggle("playing", isCur && playing);
    b.classList.toggle("selected", isCur);
  });
}

/* ---------- playback & selection ---------- */
function fmt(sec) {
  if (!isFinite(sec)) return "0:00";
  return `${Math.floor(sec / 60)}:${Math.floor(sec % 60).toString().padStart(2, "0")}`;
}

function setPlayingUI(on) {
  els.playIcon.innerHTML = on ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
  els.play.setAttribute("aria-label", on ? "Pause" : "Play");
  els.np.classList.toggle("live", on);
  renderPlayingMarks();
}

function choose(g, { play }) {
  state.current = g;
  pushHistory(g.n);
  els.np.style.setProperty("--c", g.c);
  els.npTitle.textContent = g.n;
  els.npSub.textContent = g.a ? `${g.a} — ${g.t}` : "No sample preview for this genre";
  els.play.disabled = !g.u;
  els.open.hidden = !g.p;
  if (g.p) els.open.href = `https://open.spotify.com/playlist/${g.p}`;
  updateFavButton();
  renderPlayingMarks();
  if (state.tab !== "favorites") renderList();
  if (play && g.u) {
    if (els.audio.src !== g.u) { els.audio.src = g.u; els.seek.value = 0; }
    els.audio.play().catch(() => toast("Preview unavailable right now"));
  } else if (play) {
    toast("No preview for this genre — open its playlist instead");
  }
}

function togglePlay() {
  if (!state.current) return randomGenre();
  if (els.audio.paused) {
    if (!state.current.u) return toast("No preview for this genre");
    if (els.audio.src !== state.current.u) els.audio.src = state.current.u;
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
  if (pool.length) choose(pool[Math.floor(Math.random() * pool.length)], { play: true });
}
els.random.addEventListener("click", randomGenre);

/* ---------- history, favorites, related ---------- */
function pushHistory(name) {
  state.history = [{ n: name, t: Date.now() }, ...state.history.filter((h) => h.n !== name)].slice(0, HIST_MAX);
  store.set(HIST_KEY, state.history);
}

function toggleFavorite(name) {
  state.favorites = state.favorites.includes(name) ? state.favorites.filter((n) => n !== name) : [name, ...state.favorites];
  store.set(FAV_KEY, state.favorites);
  updateFavButton();
  renderFavMarks();
  renderList();
}

function updateFavButton() {
  const on = !!state.current && state.favorites.includes(state.current.n);
  els.fav.setAttribute("aria-pressed", String(on));
  els.fav.textContent = on ? "★ Saved" : "☆ Save";
  els.fav.disabled = !state.current;
}

els.fav.addEventListener("click", () => state.current && toggleFavorite(state.current.n));

function relatedTo(g) {
  if (!g) return [];
  const words = g.w.filter((w) => w.length > 2);
  return state.all
    .filter((o) => o !== g && words.some((w) => o.w.includes(w)))
    .sort((a, b) => b.s - a.s)
    .slice(0, 40);
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function renderList() {
  let items;
  let empty;
  if (state.tab === "history") {
    items = state.history.map((h) => ({ g: state.byName.get(h.n), when: timeAgo(h.t) }));
    empty = "Genres you open will show up here.";
  } else if (state.tab === "favorites") {
    items = state.favorites.map((n) => ({ g: state.byName.get(n), when: "" }));
    empty = "Tap ☆ Save on a genre to keep it here.";
  } else {
    items = relatedTo(state.current).map((g) => ({ g, when: "" }));
    empty = "Pick a genre to see related ones.";
  }
  items = items.filter((x) => x.g);
  els.list.textContent = "";
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "note";
    li.textContent = empty;
    els.list.append(li);
    return;
  }
  for (const { g, when } of items) {
    const li = document.createElement("li");
    const sw = document.createElement("span");
    sw.className = "swatch";
    sw.style.setProperty("--c", g.c);
    const btn = document.createElement("button");
    btn.className = "name";
    const span = document.createElement("span");
    span.textContent = g.n;
    btn.append(span);
    btn.addEventListener("click", () => choose(g, { play: true }));
    const w = document.createElement("span");
    w.className = "when";
    w.textContent = when;
    li.append(sw, btn, w);
    if (state.tab !== "related") {
      const x = document.createElement("button");
      x.className = "x";
      x.setAttribute("aria-label", `Remove ${g.n}`);
      x.textContent = "×";
      x.addEventListener("click", () => {
        if (state.tab === "history") {
          state.history = state.history.filter((h) => h.n !== g.n);
          store.set(HIST_KEY, state.history);
          renderList();
        } else {
          toggleFavorite(g.n);
        }
      });
      li.append(x);
    }
    els.list.append(li);
  }
}

document.querySelectorAll(".tabs [data-tab]").forEach((b) => {
  b.addEventListener("click", () => {
    state.tab = b.dataset.tab;
    document.querySelectorAll(".tabs [data-tab]").forEach((x) => {
      x.classList.toggle("on", x === b);
      x.setAttribute("aria-selected", String(x === b));
    });
    renderList();
  });
});

els.clearTab.addEventListener("click", () => {
  if (state.tab === "history") { state.history = []; store.set(HIST_KEY, []); }
  else if (state.tab === "favorites") { state.favorites = []; store.set(FAV_KEY, []); }
  renderFavMarks();
  updateFavButton();
  renderList();
});

/* ---------- controls ---------- */
let qTimer = 0;
els.q.addEventListener("input", () => {
  state.q = els.q.value;
  clearTimeout(qTimer);
  qTimer = setTimeout(refresh, 40);
});
els.q.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && state.view[0]) choose(state.view[0], { play: true });
  if (e.key === "Escape") { els.q.value = ""; state.q = ""; refresh(); els.q.blur(); }
});

function setActive(selector, attr, value) {
  document.querySelectorAll(selector).forEach((x) => x.classList.toggle("on", x.dataset[attr] === value));
}

document.querySelectorAll("[data-view]").forEach((b) => {
  b.addEventListener("click", () => {
    state.mode = b.dataset.view;
    store.set(PREFS_KEY, { ...store.get(PREFS_KEY, {}), mode: state.mode });
    setActive("[data-view]", "view", state.mode);
    render(true);
  });
});
document.querySelectorAll("[data-sort]").forEach((b) => {
  b.addEventListener("click", () => {
    state.sort = b.dataset.sort;
    store.set(PREFS_KEY, { ...store.get(PREFS_KEY, {}), sort: state.sort });
    setActive("[data-sort]", "sort", state.sort);
    refresh();
  });
});
setActive("[data-view]", "view", state.mode);
setActive("[data-sort]", "sort", state.sort);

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
  const last = state.history[0] && state.byName.get(state.history[0].n);
  if (last && !state.current) choose(last, { play: false });
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
