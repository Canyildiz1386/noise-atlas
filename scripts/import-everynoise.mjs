// Converts an Every-Noise-style index.html (genre <div>s with inline data)
// into the compact data/genres.json used by this app.
//
// Usage: node scripts/import-everynoise.mjs <path-to-source.html> [out.json]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const [, , src, out = "data/genres.json"] = process.argv;
if (!src) {
  console.error("Usage: node scripts/import-everynoise.mjs <source.html> [out.json]");
  process.exit(1);
}

const html = readFileSync(src, "utf8");
const entityMap = { "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&#x27;": "'" };
const decode = (s) => s.replace(/&(quot|amp|lt|gt|#39|#x27);/g, (m) => entityMap[m]);

// One <div> per genre. Attribute order in the source is stable.
const re =
  /<div id=item\d+ preview_url="([^"]*)" class="genre[^"]*"[^>]*?style="color: (#[0-9a-fA-F]{3,6});[^"]*?font-size: ([\d.]+)%[^"]*"[^>]*?onclick="playx\(&quot;([^&]+)&quot;, &quot;(.*?)&quot;, this\);" title="e\.g\. (.*?)">([^<]*)</g;

const rows = [];
const seen = new Set();
let m;
while ((m = re.exec(html))) {
  const [, preview, color, size, playlist, , example, rawName] = m;
  const name = decode(rawName).trim();
  if (!name || seen.has(name)) continue;
  seen.add(name);

  // example looks like: Artist "Track"
  const ex = decode(example);
  const q = ex.indexOf(' "');
  const artist = q > 0 ? ex.slice(0, q) : "";
  const track = q > 0 ? ex.slice(q + 2).replace(/"$/, "") : ex;

  rows.push({
    n: name,                // name
    c: color.toLowerCase(), // color
    s: Math.round(parseFloat(size)), // popularity-ish size (font %)
    p: playlist,            // Spotify playlist id
    a: artist,              // sample artist
    t: track,               // sample track
    u: preview || "",       // 30s preview url
  });
}

// Biggest genres first so the first paint shows the most relevant ones.
rows.sort((x, y) => y.s - x.s || x.n.localeCompare(y.n));

// Rows are stored as arrays (not objects) to keep the file small.
const FIELDS = ["name", "color", "size", "playlist", "artist", "track", "preview"];
const payload = {
  version: new Date().toISOString().slice(0, 10),
  count: rows.length,
  fields: FIELDS,
  genres: rows.map((r) => [r.n, r.c, r.s, r.p, r.a, r.t, r.u]),
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(payload));
console.log(`Wrote ${rows.length} genres to ${out}`);
