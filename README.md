# Noise Atlas

Every music genre on one page. Search them, hear a 30-second sample, open the playlist.

Views: word cloud, treemap, and a bar chart. History and saved genres stay in your browser.

## Run it

It's a static site, so any file server works:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Data

Genres live in `data/genres.json`. To rebuild it from an Every Noise–style `index.html`:

```bash
node scripts/import-everynoise.mjs path/to/source.html data/genres.json
```

## Credits

Genre data is from [Every Noise at Once](https://everynoise.com). Samples and playlists belong to Spotify.

No license yet.
