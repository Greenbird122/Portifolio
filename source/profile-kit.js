/*
 * Shared profile loading and helpers for the native GitSkins portfolio
 * runtimes (Creative Developer, Hover Reveal, Now Streaming, Pull Me In,
 * Look At Me). Each runtime is one static index.html; this file keeps the
 * data side identical between them.
 *
 *   const kit = window.GitSkinsKit;
 *   const { profile, handle, content, sample } = await kit.load(SAMPLE);
 *
 * The profile comes from /api/portfolio-profile (with the build or published
 * slug, so saved edits in `gitskins.content` apply), from an inline
 * window.gitskinsProfile (exports), or, with no ?username, from the
 * template's own fictional SAMPLE. A failed fetch keeps the layout working
 * with the GitHub avatar and login.
 */
(() => {
  const params = new URLSearchParams(location.search);
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);
  const compact = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(n) || 0);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const LANG = { JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Go: '#00ADD8', Rust: '#dea584', Ruby: '#701516', Java: '#b07219', 'C++': '#f34b7d', C: '#555555', 'C#': '#178600', PHP: '#4F5D95', Swift: '#F05138', Kotlin: '#A97BFF', Dart: '#00B4AB', HTML: '#e34c26', CSS: '#663399', Shell: '#89e051', Vue: '#41b883', Svelte: '#ff3e00', 'Jupyter Notebook': '#DA5B0B', Elixir: '#6e4a7e', Scala: '#c22d40', Lua: '#000080' };
  // File formats, not something people are hired for.
  const NOT_A_ROLE = /^(Jupyter Notebook|HTML|CSS|SCSS|Shell|Dockerfile|Makefile|Markdown|TeX|Batchfile|PowerShell|Procfile|HCL|Nix|MDX)$/i;
  const GROUPS = [
    ['Languages', ['TypeScript', 'JavaScript', 'Python', 'Go', 'Rust', 'Java', 'C#', 'C++', 'C', 'Ruby', 'PHP', 'Elixir', 'Kotlin', 'Scala', 'Swift', 'Dart', 'Lua', 'R', 'Julia']],
    ['Frontend', ['HTML', 'CSS', 'SCSS', 'Vue', 'Svelte', 'Astro', 'MDX']],
    ['Data & AI', ['Jupyter Notebook', 'SQL', 'PLpgSQL', 'TeX']],
    ['Infra & tools', ['Shell', 'Dockerfile', 'HCL', 'Nix', 'Makefile', 'PowerShell', 'Batchfile']],
  ];

  /** Display-ready values every template needs, from a raw profile. */
  function shape(p, handle) {
    const content = (p.gitskins && p.gitskins.content) || {};
    const name = String(p.name || handle || 'Developer').trim();
    const words = name.split(/\s+/).filter((w) => !/^the$/i.test(w));
    const first = words[0] || name;
    const last = words.length > 1 ? words.slice(1).join(' ') : '';
    const langs = (p.languages || []).map((l) => (typeof l === 'string' ? l : l && l.name)).filter(Boolean);
    const roleLang = langs.find((l) => !NOT_A_ROLE.test(l));
    const role = String(content.role || (roleLang ? `${roleLang} developer` : 'Software developer')).trim();
    const skills = (Array.isArray(content.skills) && content.skills.length ? content.skills : langs).map(String).filter(Boolean);
    const repos = (p.featuredRepos && p.featuredRepos.length ? p.featuredRepos : p.pinnedRepos || [])
      .filter((r) => r && r.name && (!handle || r.name.toLowerCase() !== handle.toLowerCase()))
      .slice(0, 8)
      .map((r) => ({
        name: r.name,
        title: String(r.name).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        description: r.description || '',
        language: r.language || '',
        stars: Number(r.stars ?? r.stargazers_count ?? r.stargazerCount) || 0,
        forks: Number(r.forks ?? r.forks_count ?? r.forkCount) || 0,
        url: r.url || r.html_url || (handle ? `https://github.com/${handle}/${r.name}` : '#'),
        topics: Array.isArray(r.topics) ? r.topics.slice(0, 4) : [],
        // Only a template's own sample pictures; live projects get theirs from /api/project-picture.
        picture: typeof r.picture === 'string' && /^\/portfolio-templates\/[a-z0-9-]+\/assets\/[\w.-]+$/.test(r.picture) ? r.picture : '',
      }));
    const company = p.company && !/^(other|none|n\/a)$/i.test(String(p.company).trim()) ? String(p.company).trim() : '';
    const links = [
      p.email && { label: 'Email', short: p.email, href: `mailto:${p.email}` },
      handle && { label: 'GitHub', short: `github.com/${handle}`, href: `https://github.com/${encodeURIComponent(handle)}` },
      (p.websiteUrl || p.blog) && { label: 'Website', short: String(p.websiteUrl || p.blog).replace(/^https?:\/\//, '').replace(/\/$/, ''), href: /^https?:/.test(p.websiteUrl || p.blog) ? (p.websiteUrl || p.blog) : `https://${p.websiteUrl || p.blog}` },
      p.twitterUsername && { label: 'X', short: `@${p.twitterUsername}`, href: `https://x.com/${encodeURIComponent(p.twitterUsername)}` },
      content.linkedinUrl && { label: 'LinkedIn', short: 'LinkedIn', href: content.linkedinUrl },
      content.resumeUrl && { label: 'Résumé', short: 'Résumé (PDF)', href: content.resumeUrl },
    ].filter(Boolean);
    const groups = [];
    const used = new Set();
    for (const [title, list] of GROUPS) {
      const hit = langs.filter((l) => list.includes(l) && !used.has(l) && used.add(l));
      if (hit.length) groups.push([title, hit]);
    }
    const rest = langs.filter((l) => !used.has(l));
    if (rest.length) groups.push(['Also', rest]);
    if (Array.isArray(content.skills) && content.skills.length) groups.unshift(['Focus', content.skills.slice(0, 8)]);
    const accent = params.get('accent') || content.accent;
    return {
      raw: p, handle, content, name, first, last, langs, role, skills, repos, company, links, groups,
      bio: content.shortBio || p.bio || '',
      longBio: content.longBio || content.shortBio || p.bio || '',
      location: p.location || '',
      followers: Number(p.followers) || 0,
      contributions: Number(p.totalContributions) || 0,
      streak: Number(p.streak && (p.streak.longest ?? p.streak.longestStreak ?? p.streak.current)) || 0,
      stars: Number(p.totalStars) || repos.reduce((n, r) => n + r.stars, 0),
      repoCount: Number(p.totalRepos ?? p.publicRepos) || repos.length,
      avatar: p.avatarUrl ? p.avatarUrl + (p.avatarUrl.includes('?') ? '&' : '?') + 's=720' : '',
      photo: content.photoUrl || '',
      email: p.email || '',
      accent: accent && /^#?[0-9a-f]{6}$/i.test(accent) ? (accent.startsWith('#') ? accent : `#${accent}`) : '',
      cta: content.cta || '',
      year: new Date().getFullYear(),
    };
  }

  async function load(sample) {
    const username = (params.get('username') || (window.gitskinsProfile && (window.gitskinsProfile.username || window.gitskinsProfile.login)) || '').replace(/^@/, '').trim();
    if (window.gitskinsProfile && (window.gitskinsProfile.name || window.gitskinsProfile.login)) {
      return { ...shape(window.gitskinsProfile, username), sample: false };
    }
    if (!username || !/^[A-Za-z0-9-]{1,39}$/.test(username)) return { ...shape(sample, ''), sample: true };
    const ctx = new URLSearchParams({ username });
    for (const k of ['buildId', 'publishedSlug']) { const v = params.get(k); if (v) ctx.set(k, v); }
    try {
      const r = await fetch(`/api/portfolio-profile?${ctx}`);
      if (!r.ok) throw new Error('Profile unavailable');
      const d = await r.json();
      return { ...shape(d.profile || d, d.username || username), sample: false };
    } catch {
      return { ...shape({ name: username, login: username, avatarUrl: `https://github.com/${encodeURIComponent(username)}.png`, languages: [], featuredRepos: [] }, username), sample: false };
    }
  }

  /** The footer credit doubles as the owner's GitSkins referral link. */
  function credit(el, handle, ref) {
    if (!el) return;
    el.href = handle
      ? `https://www.gitskins.com/r/${encodeURIComponent(handle)}?to=${encodeURIComponent(`/portfolio?ref=${ref}`)}`
      : `https://www.gitskins.com/portfolio?ref=${ref}`;
    el.textContent = handle ? 'Made with GitSkins · referral link' : 'Made with GitSkins';
  }

  /** Fade-up reveals for `.rise` elements, staggered per parent. */
  function reveal(selector = '.rise') {
    // Safe to call again after more content renders: each element is observed once.
    const els = [...document.querySelectorAll(selector)].filter((e) => !e.dataset.riseSeen && (e.dataset.riseSeen = '1'));
    if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const i = [...e.target.parentNode.children].indexOf(e.target);
      setTimeout(() => e.target.classList.add('in'), (i % 4) * 90);
      io.unobserve(e.target);
    }), { threshold: 0.12 });
    els.forEach((e) => io.observe(e));
  }

  /** Counts a number up when it scrolls into view: <b data-count="1234" data-suffix="+">. */
  function counters(root = document) {
    const els = [...root.querySelectorAll('[data-count]')];
    const run = (el) => {
      const to = Number(el.dataset.count) || 0;
      const dec = Number(el.dataset.decimals) || 0;
      const fmt = (v) => (el.dataset.compact ? compact(v) : v.toLocaleString('en', { minimumFractionDigits: dec, maximumFractionDigits: dec })) + (el.dataset.suffix || '');
      if (reduced()) { el.textContent = fmt(to); return; }
      const t0 = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - t0) / 1400);
        el.textContent = fmt(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } }), { threshold: 0.4 });
    els.forEach((e) => io.observe(e));
  }

  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = reject; document.head.appendChild(s);
  });

  /*
   * Real project pictures. A sample project carries its own; a live GitHub
   * project asks /api/project-picture (website screenshot, custom social
   * image, then the first real README image), which answers 404 when there is
   * none. An exported copy asks the live site.
   */
  const API = /(^|\.)gitskins\.com$|^localhost$|^127\.0\.0\.1$/.test(location.hostname) ? '' : 'https://www.gitskins.com';
  function projectPicture(r) {
    if (!r) return '';
    if (r.picture) return r.picture;
    const m = String(r.url || '').match(/^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})\/?$/);
    return m ? `${API}/api/project-picture/${m[1]}/${m[2]}` : '';
  }
  /**
   * Shows each `[data-pic]` once its image loads (class `on`, and `has-pic`
   * on its closest `[data-pic-host]`); one that fails is removed, so the
   * template's own no-picture design stays.
   */
  function showPictures(root) {
    (root || document).querySelectorAll('[data-pic] img').forEach((img) => {
      const box = img.closest('[data-pic]');
      const done = () => {
        box.classList.add('on');
        box.closest('[data-pic-host]')?.classList.add('has-pic');
        // A wide diagram or a tall phone shot is shown whole (data-fit="whole"), a screenshot fills its frame.
        const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
        const frame = box.clientWidth / Math.max(1, box.clientHeight) || 16 / 9;
        box.dataset.fit = ratio > frame * 1.5 || ratio < frame / 1.5 ? 'whole' : 'fill';
      };
      const fail = () => box.remove();
      if (img.complete) (img.naturalWidth ? done() : fail());
      else { img.addEventListener('load', done, { once: true }); img.addEventListener('error', fail, { once: true }); }
    });
  }

  /**
   * Shrinks a big name heading until its longest word fits on screen, so a
   * long name (ALHASSANE SAMASSEKOU, FITZGERALD-OKONKWO) never runs off the
   * page or gets clipped. Re-fits when fonts load and on resize.
   * `room` returns the width available; by default the heading's own width,
   * never past the right edge of the viewport.
   */
  function fitText(el, room, min = 32) {
    if (!el) return;
    const limit = room || (() => Math.min(el.clientWidth || innerWidth, innerWidth - Math.max(0, el.getBoundingClientRect().left) - 12));
    const fit = () => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > limit() + 1 && size > min) { size -= 3; el.style.fontSize = `${size}px`; }
    };
    fit();
    document.fonts?.ready.then(fit);
    addEventListener('resize', fit);
  }

  window.GitSkinsKit = { load, shape, esc, compact, reduced, credit, reveal, counters, loadScript, LANG, params, projectPicture, showPictures, fitText };
})();
