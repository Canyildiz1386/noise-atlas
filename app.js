const DATA_URL = "data/genres.json";
const KEYS = {
  data: "noise-atlas:data",
  history: "noise-atlas:history",
  saved: "noise-atlas:saved",
  prefs: "noise-atlas:prefs",
};
const HISTORY_LIMIT = 200;
const CLOUD_BATCH = 240;
const TREEMAP_LIMIT = 420;
const CHART_LIMIT = 60;

const $ = (id) => document.getElementById(id);
const audio = $("audio");
const el = {
  q: $("q"), stats: $("stats"), letters: $("letters"), random: $("random"),
  cloud: $("cloud"), map: $("map"), chart: $("chart"), sentinel: $("sentinel"),
  empty: $("empty"), emptyQ: $("empty-q"),
  title: $("np-title"), sub: $("np-sub"), rule: $("np-rule"),
  play: $("play"), playIcon: $("play-icon"), seek: $("seek"), tNow: $("t-now"), tEnd: $("t-end"),
  fav: $("fav"), open: $("open"), artists: $("artists"), list: $("list"), clear: $("clear-tab"), toast: $("toast"),
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or disabled */ }
}

const prefs = read(KEYS.prefs, {});
const state = {
  all: [],
  byName: new Map(),
  view: [],
  query: "",
  sort: prefs.sort || "popular",
  mode: prefs.mode || "cloud",
  letter: "",
  shown: 0,
  meta: "",
  min: 0,
  max: 1,
  current: null,
  tab: "history",
  history: read(KEYS.history, []),
  saved: read(KEYS.saved, []),
};

/* ---------- data ---------- */

function hydrate(payload) {
  const i = Object.fromEntries(payload.fields.map((f, n) => [f, n]));
  return payload.genres.map((row) => {
    const g = {
      name: row[i.name],
      color: row[i.color],
      size: row[i.size],
      playlist: row[i.playlist],
      artist: row[i.artist],
      track: row[i.track],
      preview: row[i.preview],
    };
    g.text = `${g.name} ${g.artist} ${g.track}`.toLowerCase();
    g.words = g.name.toLowerCase().split(/[\s-]+/).filter(Boolean);
    return g;
  });
}

function load(text, cached) {
  const payload = JSON.parse(text);
  state.all = hydrate(payload);
  state.byName = new Map(state.all.map((g) => [g.name, g]));
  const sizes = state.all.map((g) => g.size);
  state.min = Math.min(...sizes);
  state.max = Math.max(...sizes);
  state.meta = `${payload.count.toLocaleString()} genres · ${payload.version}${cached ? " · cached" : ""}`;
  renderLetters();
  refresh();
}

async function fetchData() {
  const cached = localStorage.getItem(KEYS.data);
  if (cached) {
    try { load(cached, true); } catch { localStorage.removeItem(KEYS.data); }
  }
  try {
    const res = await fetch(DATA_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (text !== cached) {
      load(text, false);
      try {
        localStorage.removeItem(KEYS.data);
        localStorage.setItem(KEYS.data, text);
      } catch { /* too big to cache, fine */ }
    } else if (state.meta.endsWith(" · cached")) {
      state.meta = state.meta.replace(" · cached", "");
      refresh();
    }
  } catch {
    if (!state.all.length) el.stats.textContent = "Could not load genres. Check your connection and reload.";
  }
}

/* ---------- filtering ---------- */

function rank(g, q) {
  const name = g.name.toLowerCase();
  if (name === q) return 100;
  if (name.startsWith(q)) return 60;
  if (g.words.some((w) => w.startsWith(q))) return 40;
  if (name.includes(q)) return 20;
  return 0;
}

function refresh() {
  const q = state.query.trim().toLowerCase();
  let list = state.all;

  if (state.letter) {
    list = list.filter((g) => {
      const first = g.name[0].toLowerCase();
      return state.letter === "#" ? !/[a-z]/.test(first) : first === state.letter;
    });
  }

  if (q) {
    const terms = q.split(/\s+/);
    list = list.filter((g) => terms.every((t) => g.text.includes(t)));
    list = list
      .map((g) => ({ g, score: rank(g, q) }))
      .sort((a, b) => b.score - a.score || b.g.size - a.g.size)
      .map((x) => x.g);
  } else if (state.sort === "az") {
    list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  }

  state.view = list;
  el.stats.textContent = q || state.letter
    ? `${list.length.toLocaleString()} matches · ${state.meta}`
    : state.meta;
  render(true);
}

/* ---------- views ---------- */

function render(reset) {
  el.empty.hidden = state.view.length > 0;
  el.emptyQ.textContent = state.query ? `“${state.query}”` : "";
  el.cloud.hidden = state.mode !== "cloud";
  el.map.hidden = state.mode !== "map";
  el.chart.hidden = state.mode !== "chart";
  el.sentinel.hidden = state.mode !== "cloud";

  if (state.mode === "cloud") renderCloud(reset);
  if (state.mode === "map") renderTreemap();
  if (state.mode === "chart") renderChart();
  markAll();
}

function remSize(size) {
  const t = (size - state.min) / (state.max - state.min || 1);
  return (0.85 + t * 0.7).toFixed(3);
}

function withHighlight(text, query) {
  const term = query.trim().toLowerCase().split(/\s+/)[0];
  const at = term ? text.toLowerCase().indexOf(term) : -1;
  if (at < 0) return document.createTextNode(text);
  const frag = document.createDocumentFragment();
  const mark = document.createElement("mark");
  mark.textContent = text.slice(at, at + term.length);
  frag.append(text.slice(0, at), mark, text.slice(at + term.length));
  return frag;
}

function cloudItem(g) {
  const b = document.createElement("button");
  b.className = "g";
  b.dataset.name = g.name;
  b.style.setProperty("--c", g.color);
  b.style.fontSize = `${remSize(g.size)}rem`;
  b.title = g.artist ? `${g.artist} — ${g.track}` : g.name;
  b.append(withHighlight(g.name, state.query));
  b.addEventListener("click", () => choose(g, true));
  return b;
}

function renderCloud(reset) {
  if (reset) {
    el.cloud.textContent = "";
    state.shown = 0;
  }
  const end = Math.min(state.view.length, state.shown + CLOUD_BATCH);
  const frag = document.createDocumentFragment();
  for (let i = state.shown; i < end; i++) frag.append(cloudItem(state.view[i]));
  el.cloud.append(frag);
  state.shown = end;
}

// Split the weight in half, alternate direction, recurse.
function split(items, x, y, w, h, horizontal, out) {
  if (!items.length) return;
  if (items.length === 1) {
    out.push({ g: items[0].g, x, y, w, h });
    return;
  }
  const total = items.reduce((sum, it) => sum + it.weight, 0);
  let acc = 0;
  let i = 0;
  while (i < items.length - 1 && acc + items[i].weight <= total / 2) {
    acc += items[i].weight;
    i++;
  }
  if (i === 0) {
    acc = items[0].weight;
    i = 1;
  }
  const part = acc / total;
  const head = items.slice(0, i);
  const tail = items.slice(i);
  if (horizontal) {
    const w1 = w * part;
    split(head, x, y, w1, h, false, out);
    split(tail, x + w1, y, w - w1, h, false, out);
  } else {
    const h1 = h * part;
    split(head, x, y, w, h1, true, out);
    split(tail, x, y + h1, w, h - h1, true, out);
  }
}

function renderTreemap() {
  const span = state.max - state.min || 1;
  const items = state.view.slice(0, TREEMAP_LIMIT).map((g) => ({
    g,
    weight: Math.pow((g.size - state.min) / span * 0.9 + 0.1, 2),
  }));
  const boxes = [];
  split(items, 0, 0, 100, 100, true, boxes);

  const frag = document.createDocumentFragment();
  for (const { g, x, y, w, h } of boxes) {
    const b = document.createElement("button");
    b.className = "tm";
    b.dataset.name = g.name;
    b.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%;--c:${g.color};font-size:${Math.max(11, Math.min(17, Math.sqrt(w * h) * 0.8))}px`;
    b.title = g.artist ? `${g.name} — ${g.artist} “${g.track}”` : g.name;
    const name = document.createElement("span");
    name.textContent = g.name;
    b.append(name);
    if (w * h > 50 && g.artist) {
      const artist = document.createElement("small");
      artist.textContent = g.artist;
      b.append(artist);
    }
    b.addEventListener("click", () => choose(g, true));
    frag.append(b);
  }
  el.map.textContent = "";
  el.map.append(frag);
}

function renderChart() {
  const span = state.max - state.min || 1;
  const frag = document.createDocumentFragment();
  for (const g of state.view.slice(0, CHART_LIMIT)) {
    const row = document.createElement("button");
    row.className = "bar";
    row.dataset.name = g.name;
    row.style.setProperty("--c", g.color);

    const label = document.createElement("span");
    label.className = "lbl";
    label.textContent = g.name;

    const track = document.createElement("span");
    track.className = "track";
    const fill = document.createElement("span");
    fill.className = "fill";
    track.append(fill);

    const value = document.createElement("span");
    value.className = "val";
    value.textContent = g.size;

    row.append(label, track, value);
    row.addEventListener("click", () => choose(g, true));
    frag.append(row);
    requestAnimationFrame(() => {
      fill.style.width = `${8 + ((g.size - state.min) / span) * 92}%`;
    });
  }
  el.chart.textContent = "";
  el.chart.append(frag);
}

function renderLetters() {
  const present = new Set(state.all.map((g) => (/[a-z]/i.test(g.name[0]) ? g.name[0].toLowerCase() : "#")));
  el.letters.textContent = "";
  for (const L of ["#", ..."abcdefghijklmnopqrstuvwxyz"]) {
    if (!present.has(L)) continue;
    const b = document.createElement("button");
    b.textContent = L;
    b.classList.toggle("on", state.letter === L);
    b.addEventListener("click", () => {
      state.letter = state.letter === L ? "" : L;
      renderLetters();
      refresh();
    });
    el.letters.append(b);
  }
}

new IntersectionObserver((entries) => {
  if (entries.some((e) => e.isIntersecting) && state.mode === "cloud" && state.shown < state.view.length) {
    renderCloud(false);
    markAll();
  }
}, { rootMargin: "800px 0px" }).observe(el.sentinel);

function markAll() {
  const playing = !audio.paused && state.current;
  document.querySelectorAll("[data-name]").forEach((node) => {
    const name = node.dataset.name;
    node.classList.toggle("selected", !!state.current && name === state.current.name);
    node.classList.toggle("playing", !!playing && name === state.current.name);
    node.classList.toggle("fav", state.saved.includes(name));
  });
}

/* ---------- playback ---------- */

function clock(seconds) {
  if (!isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}

function setPlaying(on) {
  el.playIcon.innerHTML = on ? '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
  el.play.setAttribute("aria-label", on ? "Pause" : "Play");
  markAll();
}

function choose(g, playNow) {
  state.current = g;
  remember(g.name);
  el.title.textContent = g.name;
  el.sub.textContent = g.artist ? `${g.artist} — ${g.track}` : "No sample for this genre.";
  el.rule.style.setProperty("--c", g.color);
  el.play.disabled = !g.preview;
  el.open.hidden = !g.playlist;
  if (g.playlist) el.open.href = `https://open.spotify.com/playlist/${g.playlist}`;
  syncSaveButton();
  if (state.tab !== "saved") renderList();
  markAll();

  if (playNow && g.preview) {
    if (audio.src !== g.preview) {
      audio.src = g.preview;
      el.seek.value = 0;
    }
    audio.play().catch(() => notify("Preview unavailable right now"));
  } else if (playNow) {
    notify("No sample for this genre. Open its playlist instead.");
  }
}

function togglePlay() {
  if (!state.current) return shuffle();
  if (!audio.paused) return audio.pause();
  if (!state.current.preview) return notify("No sample for this genre.");
  if (audio.src !== state.current.preview) audio.src = state.current.preview;
  audio.play().catch(() => notify("Preview unavailable right now"));
}

audio.addEventListener("play", () => setPlaying(true));
audio.addEventListener("pause", () => setPlaying(false));
audio.addEventListener("ended", () => setPlaying(false));
audio.addEventListener("loadedmetadata", () => { el.tEnd.textContent = clock(audio.duration); });
audio.addEventListener("timeupdate", () => {
  el.tNow.textContent = clock(audio.currentTime);
  if (audio.duration) el.seek.value = (audio.currentTime / audio.duration) * 100;
});
el.seek.addEventListener("input", () => {
  if (audio.duration) audio.currentTime = (el.seek.value / 100) * audio.duration;
});
el.play.addEventListener("click", togglePlay);

function shuffle() {
  const pool = state.view.length ? state.view : state.all;
  if (pool.length) choose(pool[Math.floor(Math.random() * pool.length)], true);
}
el.random.addEventListener("click", shuffle);

/* ---------- history, saved, related ---------- */

function remember(name) {
  state.history = [{ name, at: Date.now() }, ...state.history.filter((h) => h.name !== name)].slice(0, HISTORY_LIMIT);
  write(KEYS.history, state.history);
}

function toggleSaved(name) {
  state.saved = state.saved.includes(name)
    ? state.saved.filter((n) => n !== name)
    : [name, ...state.saved];
  write(KEYS.saved, state.saved);
  syncSaveButton();
  markAll();
  renderList();
}

function syncSaveButton() {
  const on = !!state.current && state.saved.includes(state.current.name);
  el.fav.setAttribute("aria-pressed", String(on));
  el.fav.textContent = on ? "Saved" : "Save";
  el.fav.disabled = !state.current;
}

el.fav.addEventListener("click", () => state.current && toggleSaved(state.current.name));

function related(g) {
  if (!g) return [];
  const words = g.words.filter((w) => w.length > 2);
  return state.all
    .filter((o) => o !== g && words.some((w) => o.words.includes(w)))
    .sort((a, b) => b.size - a.size)
    .slice(0, 40);
}

function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function renderList() {
  let rows;
  let empty;
  if (state.tab === "history") {
    rows = state.history.map((h) => ({ g: state.byName.get(h.name), when: ago(h.at) }));
    empty = "Genres you open will show up here.";
  } else if (state.tab === "saved") {
    rows = state.saved.map((n) => ({ g: state.byName.get(n), when: "" }));
    empty = "Hit Save on a genre to keep it here.";
  } else if (state.tab === "artists") {
    rows = artistRows(state.current);
    empty = "Pick a genre to see its artists.";
  } else {
    rows = related(state.current).map((g) => ({ g, when: "" }));
    empty = "Pick a genre to see related ones.";
  }
  rows = rows.filter((r) => r.g);

  el.list.textContent = "";
  if (!rows.length) {
    const li = document.createElement("li");
    li.className = "note";
    li.textContent = empty;
    el.list.append(li);
    return;
  }

  for (const { g, when, text } of rows) {
    const li = document.createElement("li");

    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.setProperty("--c", g.color);

    const name = document.createElement("button");
    name.className = "name";
    const label = document.createElement("span");
    label.textContent = text || g.name;
    name.append(label);
    name.addEventListener("click", () => choose(g, true));

    const time = document.createElement("span");
    time.className = "when";
    time.textContent = when;

    li.append(swatch, name, time);

    if (state.tab === "history" || state.tab === "saved") {
      const x = document.createElement("button");
      x.className = "x";
      x.setAttribute("aria-label", `Remove ${g.name}`);
      x.textContent = "×";
      x.addEventListener("click", () => {
        if (state.tab === "history") {
          state.history = state.history.filter((h) => h.name !== g.name);
          write(KEYS.history, state.history);
          renderList();
        } else {
          toggleSaved(g.name);
        }
      });
      li.append(x);
    }
    el.list.append(li);
  }

  if (state.tab === "artists" && state.current) {
    const li = document.createElement("li");
    li.className = "note";
    const link = document.createElement("a");
    link.href = `https://open.spotify.com/search/${encodeURIComponent(state.current.name)}/artists`;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = `All ${state.current.name} artists on Spotify ↗`;
    li.append(link);
    el.list.append(li);
  }
}

// One sample artist per genre is all the data has, so this lists the
// sample artists of the current genre and its related genres.
function artistRows(g) {
  if (!g) return [];
  const seen = new Set();
  const rows = [];
  for (const other of [g, ...related(g)]) {
    if (!other.artist || seen.has(other.artist)) continue;
    seen.add(other.artist);
    rows.push({ g: other, when: other.name, text: other.artist });
  }
  return rows;
}

el.artists.addEventListener("click", () => {
  state.tab = "artists";
  document.querySelectorAll("[data-tab]").forEach((t) => {
    t.classList.toggle("on", t.dataset.tab === "artists");
    t.setAttribute("aria-selected", String(t.dataset.tab === "artists"));
  });
  renderList();
});

document.querySelectorAll("[data-tab]").forEach((b) => {
  b.addEventListener("click", () => {
    state.tab = b.dataset.tab;
    document.querySelectorAll("[data-tab]").forEach((t) => {
      t.classList.toggle("on", t === b);
      t.setAttribute("aria-selected", String(t === b));
    });
    renderList();
  });
});

el.clear.addEventListener("click", () => {
  if (state.tab === "history") {
    state.history = [];
    write(KEYS.history, []);
  } else if (state.tab === "saved") {
    state.saved = [];
    write(KEYS.saved, []);
  }
  syncSaveButton();
  markAll();
  renderList();
});

/* ---------- controls ---------- */

let searchTimer = 0;
el.q.addEventListener("input", () => {
  state.query = el.q.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(refresh, 40);
});
el.q.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && state.view[0]) choose(state.view[0], true);
  if (e.key === "Escape") {
    el.q.value = "";
    state.query = "";
    el.q.blur();
    refresh();
  }
});

function activate(selector, key, value) {
  document.querySelectorAll(selector).forEach((b) => b.classList.toggle("on", b.dataset[key] === value));
}

document.querySelectorAll("[data-view]").forEach((b) => {
  b.addEventListener("click", () => {
    state.mode = b.dataset.view;
    write(KEYS.prefs, { ...read(KEYS.prefs, {}), mode: state.mode });
    activate("[data-view]", "view", state.mode);
    render(true);
  });
});

document.querySelectorAll("[data-sort]").forEach((b) => {
  b.addEventListener("click", () => {
    state.sort = b.dataset.sort;
    write(KEYS.prefs, { ...read(KEYS.prefs, {}), sort: state.sort });
    activate("[data-sort]", "sort", state.sort);
    refresh();
  });
});

activate("[data-view]", "view", state.mode);
activate("[data-sort]", "sort", state.sort);

document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "/") {
    e.preventDefault();
    el.q.focus();
  } else if (e.key === " ") {
    e.preventDefault();
    togglePlay();
  } else if (e.key === "r" || e.key === "R") {
    shuffle();
  } else if (e.key === "f" || e.key === "F") {
    if (state.current) toggleSaved(state.current.name);
  }
});

function notify(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { el.toast.hidden = true; }, 2200);
}

/* ---------- start ---------- */

fetchData().then(() => {
  const last = state.history[0] && state.byName.get(state.history[0].name);
  if (last && !state.current) choose(last, false);
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
