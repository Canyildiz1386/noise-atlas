# Noise Atlas

A fast, searchable atlas of music genres. Search thousands of genres, artists and tracks,
hear a 30-second sample, jump to the playlist on Spotify, and keep history and favorites.

- **Instant search**: all data is indexed in memory, so every keystroke is a local lookup.
- **Fast loads**: the last data set is painted from `localStorage` immediately, then revalidated in the background. A service worker caches the app shell, so repeat visits are instant and the app works offline.
- **Remembers you**: history (last 200 genres), favorites and sort order live in the browser.
- **No build step**: plain HTML, CSS and JS. Deploy the folder anywhere that serves static files.

## Run locally

```bash
npx serve .            # or: python3 -m http.server 8000
```

Then open the printed URL. (Service workers need `http://localhost` or HTTPS.)

## Keyboard

| Key     | Action                     |
|---------|----------------------------|
| `/`     | Focus search               |
| `Enter` | Play the top result        |
| `Esc`   | Clear search               |
| `Space` | Play / pause the preview   |
| `R`     | Random genre               |
| `F`     | Save / unsave current genre |

## Data

The app reads `data/genres.json`. Rows are compact arrays; the header lists the field order:

```json
{ "version": "2026-12-20", "count": 6291,
  "fields": ["name","color","size","playlist","artist","track","preview"],
  "genres": [["pop","#ad8907",160,"1V6gIisPpYqgFeWbMLI0bA","Demi Lovato","Heart Attack","https://p.scdn.co/..."]] }
```

To regenerate it from an Every-Noise-style `index.html`:

```bash
node scripts/import-everynoise.mjs path/to/source.html data/genres.json
```

Preview URLs come from Spotify and may expire or be unavailable for some tracks; the
app then shows a message and still links to the playlist.

## Deploy

**GitHub Pages**: push to `main`. `.github/workflows/pages.yml` publishes the repo
(Settings → Pages → Source: *GitHub Actions*).

**Vercel**: import the repository, framework preset *Other*, no build command, output
directory `.`. `vercel.json` sets cache headers.

## License

Add your license here. Check the rights to any data you publish.
