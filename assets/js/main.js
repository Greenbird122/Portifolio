/*
 * Creative Developer runtime.
 * Adapted for Greenbird122's static snapshot from the original GitSkins
 * creative-dev template: loader, scroll-scrubbed hero, reveals, counters,
 * project rail, roadmap, live contact payload and fitted footer name.
 */
(async () => {
  const kit = window.GitSkinsKit;
  const { esc, compact, reduced } = kit;
  const $ = (s) => document.querySelector(s);

  const d = await kit.load({});
  if (d.accent) document.documentElement.style.setProperty('--accent', d.accent);
  kit.credit($('[data-credit]'), d.handle, 'creative-dev');
  document.title = `${d.name} · Portfolio`;
  const upper = (s) => String(s).toUpperCase();

  /* ---------- loader */
  $('[data-year]').textContent = d.year;
  $('[data-boot-first]').textContent = d.first;
  $('[data-boot-last]').textContent = d.last || 'Portfolio';
  $('[data-boot-role]').textContent = d.role;
  const boot = $('[data-boot]');
  const finishBoot = () => { boot.classList.add('done'); document.body.classList.remove('booting'); setTimeout(() => boot.remove(), 1200); };
  if (reduced()) finishBoot();
  else {
    const pct = $('[data-pct]'); const bar = $('[data-bar]'); const t0 = performance.now(); const DUR = 2300;
    // 100% only once the page behind the loader is actually ready (DOM built,
    // stylesheet + fonts + images in). The ramp already outlasts them on slow
    // networks; if an asset ever lags, hold at 99% with an 8 s safety cap.
    const ready = () => document.readyState === 'complete'
      && document.fonts?.status !== 'loading'
      && [...document.images].every((img) => img.complete);
    const tick = (t) => {
      const k = Math.max(0, Math.min(1, (t - t0) / DUR));
      if (k >= 1 && t - t0 < DUR + 8000 && !ready()) {
        pct.textContent = '99%'; bar.style.width = '99%';
        requestAnimationFrame(tick); return;
      }
      const v = Math.round(100 * (k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
      pct.textContent = `${v}%`; bar.style.width = `${v}%`;
      if (k < 1) requestAnimationFrame(tick); else setTimeout(finishBoot, 280);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- nav + hero copy */
  $('[data-brand]').innerHTML = `${esc(d.first)}<b>.</b>`;
  $('[data-hello]').textContent = upper(d.name);
  const split = (phrase) => { const w = String(phrase).trim().split(/\s+/); if (w.length === 1) return [w[0], '']; const cut = Math.ceil(w.length / 2); return [w.slice(0, cut).join(' '), w.slice(cut).join(' ')]; };
  const topSkill = d.skills.find((s) => s.length < 14) || d.langs[0] || 'Software';
  const headlines = (Array.isArray(d.content.headlines) && d.content.headlines.length ? d.content.headlines : [
    'Creative Developer', d.role.replace(/\b(developer|engineer)\b/i, '').trim() ? d.role : 'Full Stack Dev', `${topSkill} Engineer`,
  ]).slice(0, 4).map(split);
  const sides = [
    ['// TURNING IDEAS INTO REALITY', d.bio || `${d.first} designs and ships software in public on GitHub.`],
    ['// BUILD SCALABLE APPLICATIONS', `${compact(d.repoCount)} public repositories${d.stars ? ` and ${compact(d.stars)} stars` : ''}, from first commit to production.`],
    ['// SHIPPING IN PUBLIC', [d.company && `Currently at ${d.company}.`, d.location && `Based in ${d.location}.`, 'Open to new roles and collaborations.'].filter(Boolean).join(' ')],
    ['// ALWAYS LEARNING', `Working mostly in ${d.langs.slice(0, 3).join(', ') || 'modern web stacks'}.`],
  ];
  const H = $('[data-headline]'); const S = $('[data-side]');
  let stage = -1;
  const setStage = (i) => {
    if (i === stage) return;
    const first = stage === -1; stage = i;
    const apply = () => {
      const [a, b] = headlines[i % headlines.length];
      H.innerHTML = `<span>${esc(a)}</span>${b ? `<span>${esc(b)}</span>` : ''}`;
      // Two lines, always: long phrases get smaller type instead of wrapping.
      const longest = Math.max(a.length, b.length, 6);
      H.style.fontSize = `min(${(innerWidth < 960 ? 96 : 40) / (longest * 0.6)}vw, ${innerWidth < 960 ? 13 : 7.4}vw, 150px)`;
      const [eb, tx] = sides[i % sides.length];
      S.querySelector('.eyebrow').textContent = eb; $('[data-side-text]').textContent = tx;
    };
    if (first || reduced()) { apply(); return; }
    H.classList.add('swap'); S.classList.add('swap');
    setTimeout(() => { apply(); requestAnimationFrame(() => { H.classList.remove('swap'); S.classList.remove('swap'); }); }, 260);
  };
  setStage(0);

  /* ---------- the person */
  const person = $('[data-person]');
  const scrubTo = () => {};
  if (d.avatar) {
    person.classList.add('avatar');
    person.innerHTML = `<img alt="${esc(`${d.name}, avatar`)}" src="${esc(d.avatar)}">`;
  } else person.remove();

  const scrub = $('[data-scrub]'); const track = $('[data-track]'); const frameNo = $('[data-frame-no]');
  const nav = $('[data-nav]');
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const r = scrub.getBoundingClientRect();
    const span = scrub.offsetHeight - innerHeight;
    const p = Math.max(0, Math.min(1, -r.top / span));
    track.style.setProperty('--p', p);
    frameNo.textContent = `FRAME ${String(Math.round(1 + p * 119)).padStart(3, '0')} / 120`;
    if (!reduced()) { scrubTo(p); person.style.setProperty('--zoom', 1 + p * 0.06); }
    setStage(Math.min(headlines.length - 1, Math.floor(p * headlines.length * 0.999)));
    nav.classList.toggle('dark', r.bottom < 70);
    litStatement();
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);

  /* ---------- about: a statement that lights up word by word as it scrolls past */
  const statement = d.longBio || `I'm ${d.first}, ${/^[aeiou]/i.test(d.role) ? 'an' : 'a'} ${d.role.toLowerCase()} who turns ideas into fast, reliable products.`;
  const S2 = `${statement.replace(/\s+/g, ' ').trim()} ${d.langs.length ? `Most days that means ${d.langs.slice(0, 3).join(', ')}.` : ''}`.trim();
  const st = $('[data-statement]');
  st.innerHTML = S2.split(' ').map((w) => `<span>${esc(w)}</span> `).join('');
  const words = [...st.querySelectorAll('span')];
  function litStatement() {
    const r = st.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35)));
    const n = reduced() ? words.length : Math.round(k * words.length);
    words.forEach((w, i) => w.classList.toggle('lit', i < n));
  }
  const stats = [
    [d.repoCount, 'Public repositories'], [d.stars, 'GitHub stars'], [d.followers, 'Followers'],
    [d.contributions || d.repos.length, d.contributions ? 'Contributions this year' : 'Featured projects'],
  ];
  $('[data-stats]').innerHTML = stats.map(([n, l]) => `<div class="stat rise"><b data-count="${Number(n) || 0}"${n >= 10000 ? ' data-compact="1"' : ''}>0</b><span>${esc(l)}</span></div>`).join('');

  /* ---------- expertise */
  const expertise = d.skills.slice(0, 4);
  const blurbs = ['Where most of my commits land, from first sketch to production.', 'Something I keep sharpening on every project.', 'A big part of how I ship work people rely on.', 'Day-to-day in my open-source work.'];
  $('[data-skills]').innerHTML = expertise.map((s, i) => {
    const using = d.repos.filter((r) => r.language && r.language.toLowerCase() === s.toLowerCase());
    const p = using.length ? `${using.length} featured ${using.length === 1 ? 'project' : 'projects'}, including ${esc(using[0].title)}.` : blurbs[i % 4];
    return `<article class="glass skill rise"><small>0${i + 1} / 0${expertise.length}</small><span class="glyph">{ }</span><h3>${esc(s)}</h3><p>${p}</p></article>`;
  }).join('');

  /* ---------- projects carousel */
  const rail = $('[data-rail]');
  if (d.repos.length) {
    rail.innerHTML = d.repos.map((r, i) => {
      const tags = (r.topics.length ? r.topics : [r.language, r.forks ? `${compact(r.forks)} forks` : ''].filter(Boolean)).slice(0, 4);
      return `<a class="glass project" href="${esc(r.url)}" target="_blank" rel="noopener" style="--lang:${kit.LANG[r.language] || 'var(--accent)'}">
        <div class="row"><small>// PROJECT ${String(i + 1).padStart(2, '0')}</small>${r.language ? `<span class="chip"><i></i>${esc(r.language)}</span>` : ''}</div>
        <div class="visual" data-pic-host aria-hidden="true">${kit.projectPicture(r) ? `<i class="shot" data-pic><img src="${esc(kit.projectPicture(r))}" alt=""></i>` : ''}<b>${esc(r.title.slice(0, 2))}</b><span>★ ${compact(r.stars)}</span></div>
        <h3>${esc(r.title)}</h3><p>${esc(r.description || 'Open source on GitHub.')}</p>
        <div class="tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <div class="code"><span>CODE →</span><em>${esc(r.name)}</em></div></a>`;
    }).join('');
    kit.showPictures(rail);
    const step = () => (rail.querySelector('.project')?.offsetWidth || 400) + 18;
    $('[data-prev]').addEventListener('click', () => rail.scrollBy({ left: -step(), behavior: 'smooth' }));
    $('[data-next]').addEventListener('click', () => rail.scrollBy({ left: step(), behavior: 'smooth' }));
    let down = null; let moved = false;
    rail.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') return; down = { x: e.clientX, s: rail.scrollLeft }; moved = false; });
    addEventListener('pointermove', (e) => { if (!down) return; const dx = e.clientX - down.x; if (Math.abs(dx) > 4) { moved = true; rail.classList.add('dragging'); } rail.scrollLeft = down.s - dx; });
    addEventListener('pointerup', () => { down = null; rail.classList.remove('dragging'); });
    rail.addEventListener('click', (e) => { if (moved) { e.preventDefault(); moved = false; } }, true);
  } else $('#work').remove();

  /* ---------- roadmap */
  const groups = d.groups.length ? d.groups : [['Focus', d.skills.slice(0, 6)]];
  $('[data-road]').innerHTML = groups.slice(0, 5).map(([title, list], i) => `<div class="stop rise"><small>STAGE ${String(i + 1).padStart(2, '0')}</small><h3>${esc(title)}</h3><div>${list.slice(0, 7).map((l) => `<span class="chip">${esc(l)}</span>`).join('')}</div></div>`).join('');

  /* ---------- contact: a live payload preview, sent through the visitor's own email app */
  if (d.cta) $('[data-cta]').textContent = d.cta;
  $('[data-contact-lede]').textContent = `Have a role, a project or an idea? ${d.first} reads every message.`;
  $('[data-links]').innerHTML = d.links.map((l) => `<a class="line" href="${esc(l.href)}"${l.href.startsWith('mailto') ? '' : ' target="_blank" rel="noopener"'}><span>${esc(l.label)}</span><span>${esc(l.short)} ↗</span></a>`).join('');
  const form = $('[data-form]'); const payload = $('[data-payload]'); const send = $('[data-send]');
  const val = (n) => form.elements[n].value.trim();
  const draw = () => {
    const f = (v, ph) => (v ? `<span class="v">"${esc(v)}"</span>` : `<span class="c">[${ph}]</span>`);
    payload.innerHTML = `<span class="c">// payload_preview.json</span>\n{\n  <span class="k">to</span>: <span class="v">"${esc(d.first)}"</span>,\n  <span class="k">sender</span>: ${f(val('name'), 'Awaiting name')},\n  <span class="k">email</span>: ${f(val('email'), 'Awaiting email')},\n  <span class="k">message</span>: ${f(val('message'), 'Awaiting message')}\n}`;
    send.disabled = !(form.elements.consent.checked && val('message'));
  };
  form.addEventListener('input', draw); draw();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = `${val('message')}\n\n${val('name')}${val('email') ? ` <${val('email')}>` : ''}`;
    const to = d.email || '';
    if (to) location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`Hello from ${val('name') || 'your portfolio'}`)}&body=${encodeURIComponent(body)}`;
    else if (d.handle) window.open(`https://github.com/${encodeURIComponent(d.handle)}`, '_blank', 'noopener');
    send.textContent = to ? 'Opening your email app…' : 'Opening GitHub…';
  });

  /* ---------- footer */
  $('[data-foot-role]').textContent = d.role;
  $('[data-region]').textContent = d.location || 'Remote';
  const giant = $('[data-giant]'); giant.textContent = d.last ? `${d.first} ${d.last}` : d.first;
  // Edge to edge, whatever the length of the name: measured, because letter
  // widths vary and the box stops growing at the page's maximum width.
  const fitGiant = () => {
    giant.style.fontSize = '100px';
    const text = document.createRange(); text.selectNodeContents(giant);
    const perPx = text.getBoundingClientRect().width / 100 + 0.075;
    giant.style.fontSize = `${Math.min(giant.clientWidth / perPx, innerWidth * 0.17, 280)}px`;
  };
  fitGiant();
  document.fonts?.ready.then(fitGiant);
  addEventListener('resize', fitGiant);
  $('[data-copy]').textContent = `© ${d.year} ${d.name}`;

  // The glass spotlight follows the pointer.
  document.addEventListener('pointermove', (e) => {
    const g = e.target.closest && e.target.closest('.glass'); if (!g) return;
    const r = g.getBoundingClientRect(); g.style.setProperty('--mx', `${e.clientX - r.left}px`); g.style.setProperty('--my', `${e.clientY - r.top}px`);
  });

  kit.reveal(); kit.counters(); onScroll();
})();
