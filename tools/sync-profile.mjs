#!/usr/bin/env node
/*
 * Refreshes assets/data/profile.js from GitHub.
 *
 * Selection rule A: pinned repositories first, in their pinned order, then the
 * top-starred public repositories until 6 featured slots are filled (ties go
 * to the most recently pushed, then the name). Forks, private repositories
 * and the repository hosting this site (auto-fill only) are skipped.
 *
 * Auth: GITHUB_TOKEN (provided automatically inside GitHub Actions; locally
 * use a token that can read public data). Optional: PROFILE_LOGIN overrides
 * the login to sync.
 *
 * Only GitHub-derived keys are rewritten. avatarUrl, gitskins content and any
 * other keys in the existing snapshot are preserved, and the file is only
 * touched when its bytes actually change.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'assets/data/profile.js');
const API = 'https://api.github.com';
const FEATURED_SLOTS = 6;
const TOP_LANGUAGES = 5;
const FALLBACK_COLOR = '#8b8b95';

// Same palette as assets/js/profile-kit.js, plus a few common extras.
const LANG_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Go: '#00ADD8', Rust: '#dea584',
  Ruby: '#701516', Java: '#b07219', 'C++': '#f34b7d', C: '#555555', 'C#': '#178600', PHP: '#4F5D95',
  Swift: '#F05138', Kotlin: '#A97BFF', Dart: '#00B4AB', HTML: '#e34c26', CSS: '#663399', SCSS: '#c6538c',
  Shell: '#89e051', Vue: '#41b883', Svelte: '#ff3e00', 'Jupyter Notebook': '#DA5B0B', Elixir: '#6e4a7e',
  Scala: '#c22d40', Lua: '#000080', PowerShell: '#012456', Dockerfile: '#384d54', HCL: '#844fba',
  Nix: '#7e7eff', Makefile: '#427819', Batchfile: '#c1f12e', R: '#198ce7', Julia: '#a270ba',
};

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) {
  console.error('sync-profile: GITHUB_TOKEN is required (Actions provides it automatically).');
  process.exit(1);
}

function readSnapshot() {
  const src = fs.readFileSync(FILE, 'utf8');
  const win = {};
  new Function('window', src)(win);
  if (!win.gitskinsProfile) throw new Error('assets/data/profile.js does not define window.gitskinsProfile');
  return win.gitskinsProfile;
}

const HEADERS = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'greenbird122-portfolio-sync',
};

async function rest(url) {
  const res = await fetch(`${API}${url}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`GitHub REST ${res.status} for ${url}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function gql(query, variables) {
  const res = await fetch(`${API}/graphql`, {
    method: 'POST',
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) throw new Error(`GitHub GraphQL ${res.status}: ${JSON.stringify(body.errors || body).slice(0, 400)}`);
  return body.data;
}

const REPO_FIELDS = `
  name
  description
  stargazerCount
  forkCount
  url
  isFork
  isPrivate
  pushedAt
  primaryLanguage { name }
`;

async function fetchGitHub(login) {
  const query = `
    query Sync($login: String!, $after: String) {
      user(login: $login) {
        pinnedItems(first: 6, types: REPOSITORY) {
          nodes { ... on Repository { ${REPO_FIELDS} } }
        }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks { contributionDays { contributionCount date } }
          }
        }
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false, orderBy: { field: PUSHED_AT, direction: DESC }) {
          pageInfo { hasNextPage endCursor }
          nodes {
            ${REPO_FIELDS}
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
          }
        }
      }
    }`;
  const pinned = [];
  const repos = [];
  let calendar = null;
  let after = null;
  for (let page = 0; page < 10; page++) {
    const data = await gql(query, { login, after });
    if (!data.user) throw new Error(`GitHub user "${login}" was not found.`);
    if (!page) pinned.push(...data.user.pinnedItems.nodes.filter(Boolean));
    calendar = data.user.contributionsCollection.contributionCalendar;
    repos.push(...data.user.repositories.nodes.filter(Boolean));
    if (!data.user.repositories.pageInfo.hasNextPage) break;
    after = data.user.repositories.pageInfo.endCursor;
  }
  return { pinned, repos, calendar };
}

const toRepo = (r) => ({
  name: r.name,
  description: r.description ?? null,
  stars: Number(r.stargazerCount) || 0,
  forks: Number(r.forkCount) || 0,
  language: r.primaryLanguage?.name ?? null,
  url: r.url,
});

function buildLanguages(repos) {
  const bytes = new Map();
  for (const r of repos) {
    for (const edge of r.languages?.edges || []) {
      const name = edge.node?.name;
      if (name) bytes.set(name, (bytes.get(name) || 0) + (Number(edge.size) || 0));
    }
  }
  const total = [...bytes.values()].reduce((a, b) => a + b, 0);
  return [...bytes.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP_LANGUAGES)
    .map(([name, size]) => ({
      name,
      color: LANG_COLORS[name] || FALLBACK_COLOR,
      percentage: total ? Math.round((size / total) * 100) : 0,
    }));
}

function buildStreak(calendar) {
  const days = (calendar?.weeks || []).flatMap((w) => w.contributionDays || []);
  if (!days.length) return null;
  let longest = 0;
  let run = 0;
  let totalDays = 0;
  for (const d of days) {
    if (d.contributionCount > 0) {
      run += 1;
      totalDays += 1;
      if (run > longest) longest = run;
    } else run = 0;
  }
  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && days[i].contributionCount === 0) i -= 1; // today may not be counted yet
  for (; i >= 0 && days[i].contributionCount > 0; i -= 1) current += 1;
  return { current, longest, totalDays };
}

function pickFeatured(pinnedNodes, repos, selfRepo) {
  const eligible = (r) => r && !r.isFork && !r.isPrivate;
  const featured = pinnedNodes.filter(eligible).map(toRepo);
  const taken = new Set(featured.map((r) => r.name.toLowerCase()));
  const fill = repos
    .filter((r) => eligible(r) && r.name.toLowerCase() !== selfRepo && !taken.has(r.name.toLowerCase()))
    .sort((a, b) => (Number(b.stargazerCount) || 0) - (Number(a.stargazerCount) || 0)
      || String(b.pushedAt || '').localeCompare(String(a.pushedAt || ''))
      || a.name.localeCompare(b.name));
  for (const r of fill) {
    if (featured.length >= FEATURED_SLOTS) break;
    featured.push(toRepo(r));
  }
  return featured.slice(0, FEATURED_SLOTS);
}

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

async function main() {
  const prev = readSnapshot();
  const login = process.env.PROFILE_LOGIN || prev.username || prev.login || 'Greenbird122';
  const selfRepo = ((process.env.GITHUB_REPOSITORY || '').split('/')[1] || '').toLowerCase();

  const [user, gh] = await Promise.all([rest(`/users/${encodeURIComponent(login)}`), fetchGitHub(login)]);
  const repos = gh.repos;

  const pinnedRepos = gh.pinned.filter((r) => r && !r.isFork && !r.isPrivate).map(toRepo);
  const featuredRepos = pickFeatured(gh.pinned, repos, selfRepo);

  const next = { ...prev };
  Object.assign(next, {
    username: String(user.login || login).toLowerCase(),
    name: clean(user.name) || user.login || login,
    // Keep the local avatar (works over file://); only fall back to GitHub if none exists.
    avatarUrl: prev.avatarUrl || user.avatar_url,
    bio: user.bio || null,
    location: clean(user.location),
    company: clean(user.company),
    websiteUrl: clean(user.blog),
    twitterUsername: clean(user.twitter_username),
    followers: Number(user.followers) || 0,
    following: Number(user.following) || 0,
    totalContributions: Number(gh.calendar?.totalContributions) || 0,
    totalStars: repos.reduce((n, r) => n + (Number(r.stargazerCount) || 0), 0),
    totalRepos: repos.length,
    languages: buildLanguages(repos),
    pinnedRepos,
    featuredRepos,
    streak: buildStreak(gh.calendar) || prev.streak,
  });
  // `email` is deliberately not synced: GitHub's REST field varies with who
  // is asking. If you want the mailto: contact flow, add it to profile.js by hand.

  const header = `/*
 * Local profile snapshot for ${next.name} (${user.login || login}).
 * Generated by tools/sync-profile.mjs — refreshed hourly by
 * .github/workflows/sync-profile.yml. Everything is static, so the portfolio
 * runs anywhere with no runtime API calls. avatarUrl, gitskins content and
 * any other non-GitHub keys are preserved across syncs.
 */
`;
  const output = `${header}window.gitskinsProfile = ${JSON.stringify(next, null, 2)};\n`;
  const current = fs.readFileSync(FILE, 'utf8');
  if (current === output) console.log('profile.js is already up to date.');
  else {
    fs.writeFileSync(FILE, output);
    console.log('profile.js updated.');
  }
  console.log(`repos ${next.totalRepos}, stars ${next.totalStars}, contributions ${next.totalContributions}, followers ${next.followers}`);
  console.log(`languages ${next.languages.map((l) => `${l.name} ${l.percentage}%`).join(', ')}`);
  console.log(`pinned ${pinnedRepos.length} (${pinnedRepos.map((r) => r.name).join(', ') || 'none'})`);
  console.log(`featured ${featuredRepos.map((r) => r.name).join(', ')}`);
}

main().catch((err) => {
  console.error(`sync-profile: ${err.message}`);
  process.exit(1);
});
