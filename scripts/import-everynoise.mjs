// Turns an Every Noise page into data/genres.json.
// Usage: node scripts/import-everynoise.mjs <source.html> [out.json]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const [, , source, out = "data/genres.json"] = process.argv;
if (!source) {
  console.error("Usage: node scripts/import-everynoise.mjs <source.html> [out.json]");
  process.exit(1);
}

const ENTITIES = { "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&#x27;": "'" };
const decode = (s) => s.replace(/&(quot|amp|lt|gt|#39|#x27);/g, (m) => ENTITIES[m]);

const html = readFileSync(source, "utf8");
const pattern =
  /<div id=item\d+ preview_url="([^"]*)" class="genre[^"]*"[^>]*?style="color: (#[0-9a-fA-F]{3,6});[^"]*?font-size: ([\d.]+)%[^"]*"[^>]*?onclick="playx\(&quot;([^&]+)&quot;, &quot;(.*?)&quot;, this\);" title="e\.g\. (.*?)">([^<]*)</g;

const seen = new Set();
const rows = [];
for (const [, preview, color, size, playlist, , example, rawName] of html.matchAll(pattern)) {
  const name = decode(rawName).trim();
  if (!name || seen.has(name)) continue;
  seen.add(name);

  // The example text looks like: Artist "Track"
  const text = decode(example);
  const split = text.indexOf(' "');
  const artist = split > 0 ? text.slice(0, split) : "";
  const track = split > 0 ? text.slice(split + 2).replace(/"$/, "") : text;

  rows.push({
    name,
    color: color.toLowerCase(),
    size: Math.round(parseFloat(size)),
    playlist,
    artist,
    track,
    preview: preview || "",
  });
}

rows.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));

const fields = ["name", "color", "size", "playlist", "artist", "track", "preview"];
const payload = {
  version: new Date().toISOString().slice(0, 10),
  count: rows.length,
  fields,
  genres: rows.map((r) => fields.map((f) => r[f])),
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(payload));
console.log(`Wrote ${rows.length} genres to ${out}`);
