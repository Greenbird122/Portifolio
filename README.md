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

The layout adapts down to 320px-wide phones (Galaxy S9+, S8/S24 and 320–412px widths verified
with no horizontal overflow) up to wide desktops.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | Page markup (sections, nav, loader, form). |
| `assets/css/style.css` | Template CSS; both Geist fonts are embedded as data URIs so `file://` matches the server exactly. |
| `assets/js/main.js` | Runtime: loader, hero scrub, reveals, counters, rail, roadmap, contact, footer fit. |
| `assets/js/profile-kit.js` | Shared helpers: profile loading, escaping, reveals, counters, language colours, credit link. |
| `assets/data/profile.js` | The embedded profile snapshot (`window.gitskinsProfile`), refreshed from GitHub by the sync workflow (see below). |
| `assets/fonts/`, `assets/img/` | Original font files (for reference; the CSS embeds them) and local avatar/favicon. |
| `source/page.html` | Original downloaded template source, kept for comparison. |
| `tools/test-local.mjs` | 17-check behaviour suite (Playwright + local Chrome). |
| `tools/sync-profile.mjs` | Refreshes the snapshot from the GitHub API. |
| `.github/workflows/sync-profile.yml` | Hourly + manual workflow that runs the sync and commits any change. |

## Editing content

Almost all copy is generated from `assets/data/profile.js`. GitHub-derived fields are rewritten
by the sync workflow, so hand edits to those last only until the next run; everything else is
preserved:

- `name` (drives the loader and footer; first/last are derived from it).
- `bio`, `location`, `company`, `websiteUrl`, `twitterUsername` feed hero side copy, contact links and footer.
- `totalRepos` (public non-fork repositories), `totalStars`, `followers`, `totalContributions` feed the About counters and side copy.
- `languages` drives the skills cards and roadmap; `featuredRepos` drives the project rail.
- Preserved by sync: `avatarUrl` (kept local so the site never makes runtime external requests — replace `assets/img/avatar.png` by hand to change it) and any extra keys such as `gitskins`.
- `email` is not synced (GitHub's API field varies with who is asking). Add `email: 'you@example.com'` to the snapshot by hand if you want the form to open a `mailto:` draft and an Email row in the contact links.

Text that lives in `main.js` rather than the snapshot:

- Headline stages fall back to `Creative Developer`, `Python Developer`, `Python Engineer` from the profile role/skills.
- Contact form has no email in the snapshot, so a valid submit opens `https://github.com/greenbird122` in a new tab and the button reads “Opening GitHub…”. Add `email: 'you@example.com'` to the snapshot to switch to the `mailto:` path and add an Email row to the contact links.

Project cards use the template's gradient/initial artwork because the preview's picture
endpoint returns no image; no external placeholders were substituted.

## GitHub sync

`.github/workflows/sync-profile.yml` keeps the snapshot fresh without a backend or database:

- Runs **hourly at :17** (off the top of the hour, when GitHub delays jobs) and on demand from
  **Actions → Sync GitHub profile → Run workflow**.
- Uses the built-in `GITHUB_TOKEN` on `ubuntu-latest` — no secrets to set up, $0 on a public repository.
- `tools/sync-profile.mjs` rewrites `assets/data/profile.js`; the workflow commits and pushes only
  when the file actually changed.
- **60-day pause guard:** if nothing has changed for 50+ days, the workflow pushes an empty commit
  so GitHub does not disable the schedule for inactivity.

**Featured projects (rule A):** pinned repositories first, in their pinned order, then the
top-starred public repositories until 6 slots are filled (ties: most recently pushed, then name).
Forks, private repositories and the repository hosting this site (auto-fill only) are skipped.
Pins are managed on your GitHub profile with **Customize your pins**; with no pins (the current
state), the six come from the star ranking. A new repo therefore appears automatically only if it
earns a top-six star spot or you pin it; a repo made private, or unpinned, drops out on the next run.

**Manual refresh locally:**

```powershell
$env:GITHUB_TOKEN = "<token that can read public GitHub data>"
node tools/sync-profile.mjs        # or: npm run sync
```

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

The pixel comparison against the live GitSkins preview (capture/compare scripts need the live
preview URL and are not part of this repository) showed identical layout, typography and effects
at all 14 desktop (1536×720) and 12 mobile (390×844) states; the only differing pixels were the
live GitHub counters and project picks, which the snapshot now updates via the sync above.

## Hosting

It is a plain static site with `index.html` at the root — no build step, no server code, no
environment variables. GitHub Pages (deploy from the `main` branch, `/` root), Netlify, Vercel,
Cloudflare Pages or any static host will serve it as-is.

When Pages deploys from the `main` branch, the sync workflow's commits trigger a redeploy, so a
profile change is live within one sync run plus the Pages build (typically under a minute, plus
any Pages cache). If you later switch to a custom Actions Pages deploy, note that pushes made with
the built-in `GITHUB_TOKEN` do not trigger other workflows — use `workflow_dispatch` or a
`workflow_run` trigger for that deploy.

## Provenance

Design, CSS and runtime are adapted from the GitSkins “Creative Developer” template preview for
`Greenbird122`. The footer credit/referral link is preserved from the original.
