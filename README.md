# Creative Developer — Ijakaa Paul (`Greenbird122`)

A self-contained local clone of the GitSkins **Creative Developer** portfolio preview:
loader, scroll-scrubbed hero, reveals, counters, project rail, roadmap, contact payload
and fitted footer. It runs with no build step and makes no network requests.

## Open it

- **Double-click `index.html`** (works over `file://` — fonts, avatar and scripts are all local), or
- serve the folder with any static server:

  ```powershell
  python -m http.server 4173 --bind 127.0.0.1
  # http://127.0.0.1:4173/
  ```

The layout is designed for 366px and wider; below that the page still clips horizontally
(`overflow-x: hidden`) instead of scrolling sideways.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | Page markup (sections, nav, loader, form). |
| `assets/css/style.css` | Template CSS; both Geist fonts are embedded as data URIs so `file://` matches the server exactly. |
| `assets/js/main.js` | Runtime: loader, hero scrub, reveals, counters, rail, roadmap, contact, footer fit. |
| `assets/js/profile-kit.js` | Shared helpers: profile loading, escaping, reveals, counters, language colours, credit link. |
| `assets/data/profile.js` | The embedded profile snapshot (`window.gitskinsProfile`) — **edit profile content here**. |
| `assets/fonts/`, `assets/img/` | Original font files (for reference; the CSS embeds them) and local avatar/favicon. |
| `source/page.html` | Original downloaded template source, kept for comparison. |
| `tools/test-local.mjs` | 17-check behaviour suite (Playwright + local Chrome). |

## Editing content

Almost all copy is generated from `assets/data/profile.js`:

- `name`, `first`/`last` are derived from `name`; `name` also drives the loader and footer.
- `bio`, `location`, `company`, `websiteUrl`, `twitterUsername` feed hero side copy, contact links and footer.
- `totalRepos`, `totalStars`, `followers`, `totalContributions` feed the About counters and side copy.
- `languages` drives the skills cards and roadmap; `featuredRepos` drives the project rail.

Text that lives in `main.js` rather than the snapshot:

- Headline stages fall back to `Creative Developer`, `Python Developer`, `Python Engineer` from the profile role/skills.
- Contact form has no email in the snapshot, so a valid submit opens `https://github.com/greenbird122` in a new tab and the button reads “Opening GitHub…”. Add `email: 'you@example.com'` to the snapshot to switch to the `mailto:` path and add an Email row to the contact links.

Project cards use the template's gradient/initial artwork because the preview's picture
endpoint returns no image; no external placeholders were substituted.

## Checks

```powershell
npm install                                   # once, installs playwright-core
python -m http.server 4173 --bind 127.0.0.1   # in one terminal
npm test                                      # 17 behaviour checks; report in reference/test-report.json
```

`tools/test-local.mjs` covers loader timing, hero scrub and handoff, anchors, reveals, counters,
spotlight, roadmap, rail arrows/drag/click suppression, contact payload and submit, footer fit,
reduced motion, mobile and breakpoints, and local-only requests. It expects Chrome at
`C:/Program Files/Google/Chrome/Application/chrome.exe` (edit `CHROME` at the top of the script
for another path).

The pixel comparison against the live GitSkins preview reported **0 changed pixels** at all 14
desktop (1536×720) and 12 mobile (390×844) states; those capture/compare scripts need the live
preview URL and are not part of this repository.

## Hosting

It is a plain static site with `index.html` at the root — no build step, no server code, no
environment variables. GitHub Pages (deploy from the `main` branch, `/` root), Netlify, Vercel,
Cloudflare Pages or any static host will serve it as-is.

## Provenance

Design, CSS and runtime are adapted from the GitSkins “Creative Developer” template preview for
`Greenbird122`. The footer credit/referral link is preserved from the original.
