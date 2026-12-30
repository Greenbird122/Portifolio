import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://127.0.0.1:4173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const YEAR = new Date().getFullYear();
const results = [];
const allRequests = new Set();
const browser = await chromium.launch({ executablePath: CHROME, headless: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => Number(String(v).replace(/,/g, ''));

async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`PASS  ${name} (${Date.now() - t0}ms)`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - t0, error: err.stack || String(err) });
    console.log(`FAIL  ${name} (${Date.now() - t0}ms)`);
    console.log(String(err.stack || err).split('\n').slice(0, 6).join('\n'));
  }
}

async function openPage({ viewport = { width: 1536, height: 720 }, mobile = false, reducedMotion, init, ready = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, reducedMotion });
  const requests = [];
  const errors = [];
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on('request', (r) => { requests.push(r.url()); allRequests.add(r.url()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (ready) {
    await page.waitForFunction(() => !document.querySelector('[data-boot]'), null, { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
  }
  return { ctx, page, requests, errors };
}

async function scrollInstant(page, y) {
  await page.evaluate((yy) => {
    document.documentElement.classList.add('instant');
    window.scrollTo(0, yy);
  }, y);
}

/* ------------------------------------------------------------------ */
/* 1. Boot loader                                                      */
/* ------------------------------------------------------------------ */
await step('boot loader: content, motion, progress, clip reveal, unlock, local-only assets', async () => {
  const { ctx, page, requests, errors } = await openPage({
    ready: false,
    init: () => {
      window.__bootProbe = {};
      document.addEventListener('DOMContentLoaded', () => {
        const p = window.__bootProbe;
        p.dclAt = performance.now();
        const boot = document.querySelector('[data-boot]');
        if (!boot) return;
        p.seenAtDcl = true;
        new MutationObserver(() => {
          if (boot.classList.contains('done') && !p.doneAt) p.doneAt = performance.now();
        }).observe(boot, { attributes: true, attributeFilter: ['class'] });
        new MutationObserver(() => {
          if (!document.querySelector('[data-boot]') && !p.removedAt) p.removedAt = performance.now();
        }).observe(document.body, { childList: true });
      });
    },
  });

  const early = await page.evaluate(() => {
    const boot = document.querySelector('[data-boot]');
    const i1 = boot.querySelector('h2 span:nth-child(1) i');
    const i2 = boot.querySelector('h2 span:nth-child(2) i');
    const role = boot.querySelector('.role');
    const dot = boot.querySelector('.bottom span:first-child');
    const css = (el, pseudo) => getComputedStyle(el, pseudo);
    return {
      boot: !!boot,
      bodyClass: document.body.className,
      overflowX: getComputedStyle(document.body).overflowX,
      overflowY: getComputedStyle(document.body).overflowY,
      text: boot.innerText,
      year: boot.querySelector('[data-year]').textContent,
      pct: boot.querySelector('[data-pct]').textContent,
      bar: boot.querySelector('[data-bar]').style.width,
      h2: boot.querySelector('h2').innerText,
      fontH2: css(boot.querySelector('h2')).fontSize,
      h2Weight: css(boot.querySelector('h2')).fontWeight,
      pctFont: css(boot.querySelector('.pct')).fontSize,
      slot1: { name: css(i1).animationName, duration: css(i1).animationDuration, delay: css(i1).animationDelay, timing: css(i1).animationTimingFunction, fill: css(i1).animationFillMode },
      slot2: { name: css(i2).animationName, delay: css(i2).animationDelay, color: css(i2).color },
      role: { name: css(role).animationName, duration: css(role).animationDuration, delay: css(role).animationDelay },
      dot: { name: css(dot, '::before').animationName, duration: css(dot, '::before').animationDuration, timing: css(dot, '::before').animationTimingFunction, iter: css(dot, '::before').animationIterationCount, bg: css(dot, '::before').backgroundColor },
      bootTransition: css(boot).transitionDuration,
    };
  });

  assert.equal(early.boot, true);
  assert.match(early.bodyClass, /\bbooting\b/);
  assert.equal(early.overflowX, 'hidden');
  assert.equal(early.overflowY, 'hidden');
  assert.match(early.text, /INITIALIZING SYSTEM/);
  assert.match(early.text, new RegExp(`PORTFOLIO ${YEAR}`));
  assert.match(early.text, /I?JAKAA/i);
  assert.match(early.text, /PAUL/);
  assert.match(early.text, /PYTHON DEVELOPER/);
  assert.match(early.text, /LOADING MODULES\.\.\./);
  assert.match(early.text, /SECURE CONNECTION/);
  assert.equal(early.year, String(YEAR));
  assert.match(early.pct, /^\d+%$/);
  assert.ok(parseInt(early.pct, 10) < 100, 'loader should still be running at DOMContentLoaded');
  // The bar is static markup with no inline width until the first rAF tick runs.
  assert.ok(early.bar === '' || early.bar === early.pct, `bar width "${early.bar}" vs pct "${early.pct}"`);
  assert.ok(Math.abs(parseFloat(early.fontH2) - Math.min(176, 1536 * 0.11)) < 0.2, `boot h2 size ${early.fontH2}`);
  assert.equal(early.h2Weight, '800');
  assert.ok(Math.abs(parseFloat(early.pctFont) - 230) < 0.2, `pct size ${early.pctFont}`);
  assert.deepEqual(early.slot1, { name: 'slot', duration: '1s', delay: '0s', timing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
  assert.equal(early.slot2.name, 'slot');
  assert.equal(early.slot2.delay, '0.12s');
  assert.equal(early.slot2.color, 'rgb(75, 75, 82)');
  assert.deepEqual(early.role, { name: 'fade', duration: '0.8s', delay: '0.5s' });
  assert.deepEqual(early.dot, { name: 'blink', duration: '1s', timing: 'steps(2)', iter: 'infinite', bg: 'rgb(61, 220, 132)' });
  assert.equal(early.bootTransition, '1.1s');

  await page.waitForTimeout(500);
  const midProgress = await page.evaluate(() => {
    const boot = document.querySelector('[data-boot]');
    const pct = boot.querySelector('[data-pct]').textContent;
    const bar = boot.querySelector('[data-bar]');
    return { pct, styleWidth: bar.style.width, pxWidth: bar.getBoundingClientRect().width, barWidth: bar.parentElement.getBoundingClientRect().width, done: boot.classList.contains('done') };
  });
  assert.ok(parseInt(midProgress.pct, 10) > 0 && parseInt(midProgress.pct, 10) < 100, `mid progress ${midProgress.pct}`);
  assert.equal(midProgress.styleWidth, midProgress.pct);
  assert.ok(Math.abs(midProgress.pxWidth / midProgress.barWidth * 100 - parseInt(midProgress.pct, 10)) < 1.2);
  assert.equal(midProgress.done, false);

  await page.waitForFunction(() => document.querySelector('[data-boot]')?.classList.contains('done'), null, { timeout: 8000 });
  const atDone = await page.evaluate(() => ({
    pct: document.querySelector('[data-pct]').textContent,
    bar: document.querySelector('[data-bar]').style.width,
    bodyClass: document.body.className,
    bootStillThere: !!document.querySelector('[data-boot]'),
  }));
  assert.equal(atDone.pct, '100%');
  assert.equal(atDone.bar, '100%');
  assert.match(atDone.bodyClass, /^(?!.*\bbooting\b).*$/);
  assert.equal(atDone.bootStillThere, true);

  await page.waitForTimeout(450);
  const clipMid = await page.evaluate(() => ({ clip: getComputedStyle(document.querySelector('[data-boot]')).clipPath, exists: !!document.querySelector('[data-boot]') }));
  assert.equal(clipMid.exists, true, 'boot should still be transitioning at 450ms');
  const m = clipMid.clip.match(/^inset\(0px 0px ([\d.]+)%(?: 0px)?\)$/);
  assert.ok(m, `clip-path mid transition: ${clipMid.clip}`);
  const clipped = parseFloat(m[1]);
  assert.ok(clipped > 2 && clipped < 99.5, `clip reveal should be partway: ${clipped}%`);

  await page.waitForFunction(() => !document.querySelector('[data-boot]'), null, { timeout: 5000 });
  const after = await page.evaluate(() => ({
    probe: window.__bootProbe,
    bodyClass: document.body.className,
    overflowX: getComputedStyle(document.body).overflowX,
    overflowY: getComputedStyle(document.body).overflowY,
    title: document.title,
    boot: !!document.querySelector('[data-boot]'),
    h1: document.querySelector('h1').innerText,
    fonts: [...document.fonts].map((f) => ({ family: f.family, status: f.status })),
    avatar: [document.querySelector('[data-person] img')?.naturalWidth, document.querySelector('[data-person] img')?.complete],
  }));
  assert.equal(after.boot, false);
  assert.ok(after.fonts.length >= 2 && after.fonts.every((f) => f.status === 'loaded'), `fonts loaded: ${JSON.stringify(after.fonts)}`);
  assert.deepEqual(after.avatar, [420, true]);
  assert.ok(!/\bbooting\b/.test(after.bodyClass));
  assert.equal(after.overflowX, 'hidden');
  assert.equal(after.overflowY, 'auto');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-scrub]')).position), 'relative');
  assert.equal(await page.evaluate(() => document.querySelector('[data-boot]')), null);
  assert.equal(after.title, 'Ijakaa Paul · Portfolio');
  assert.equal(after.h1, 'CREATIVE\nDEVELOPER');
  assert.equal(after.probe.seenAtDcl, true);
  const doneDelay = after.probe.doneAt - after.probe.dclAt;
  const removeDelay = after.probe.removedAt - after.probe.doneAt;
  // The loader clock starts when main.js begins executing, which is before DOMContentLoaded
  // (by the time fonts/stylesheets/images finish loading); removal is timed purely from `done`.
  assert.ok(doneDelay >= 1600 && doneDelay <= 4200, `done delay from DCL ${doneDelay}`);
  assert.ok(removeDelay >= 1050 && removeDelay <= 1900, `remove delay ${removeDelay}`);
  assert.ok(removeDelay >= 1050 && removeDelay <= 1900, `remove delay ${removeDelay}`);

  assert.ok(requests.length >= 6, 'expected local assets to load');
  assert.deepEqual([...new Set(requests.filter((u) => !u.startsWith(BASE)))], [], 'all requests must stay local');
  assert.ok(requests.some((u) => /avatar\.png\?s=720$/.test(u)));
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 2. Hero scrub, stage handoff, statement lighting, smooth anchors    */
/* ------------------------------------------------------------------ */
await step('hero scrub: frame counter, track, zoom, copy stages, statement words, dark threshold', async () => {
  const { ctx, page, errors } = await openPage();
  await page.evaluate(() => document.documentElement.classList.add('instant'));

  const expected = [
    { lines: ['CREATIVE', 'DEVELOPER'], eyebrow: '// TURNING IDEAS INTO REALITY', copy: 'Read, plan, code , execute Debug, execute, try again' },
    { lines: ['PYTHON', 'DEVELOPER'], eyebrow: '// BUILD SCALABLE APPLICATIONS', copy: '14 public repositories and 10 stars, from first commit to production.' },
    { lines: ['PYTHON', 'ENGINEER'], eyebrow: '// SHIPPING IN PUBLIC', copy: 'Currently at ATIH. Based in Kenya. Open to new roles and collaborations.' },
  ];
  const positions = [0, 300, 600, 900, 1300, 1800, 2377, 2379, 2448, 2600];
  for (const y of positions) {
    await scrollInstant(page, y);
    // Let the scroll handler run on its rAF, then if this position enters a new stage wait for
    // the 260ms handoff and the subsequent class removal that starts the fade-in.
    const targetStage = Math.min(2, Math.floor(Math.max(0, Math.min(1, y / 1728)) * 3 * 0.999));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await page.waitForFunction((text) => {
      const H = document.querySelector('[data-headline]'); const S = document.querySelector('[data-side]');
      return !H.classList.contains('swap') && !S.classList.contains('swap') && H.innerText === text;
    }, expected[targetStage].lines.join('\n'), { timeout: 4000 });
    const s = await page.evaluate(() => {
      const scrub = document.querySelector('[data-scrub]');
      const person = document.querySelector('[data-person]');
      const st = document.querySelector('[data-statement]');
      const track = document.querySelector('[data-track]');
      const r = scrub.getBoundingClientRect();
      const sr = st.getBoundingClientRect();
      const words = [...st.querySelectorAll('span')];
      const k = Math.max(0, Math.min(1, (innerHeight * 0.85 - sr.top) / (sr.height + innerHeight * 0.35)));
      return {
        y: scrollY, top: r.top, bottom: r.bottom, span: scrub.offsetHeight - innerHeight,
        frame: document.querySelector('[data-frame-no]').textContent,
        p: parseFloat(track.style.getPropertyValue('--p')),
        zoom: parseFloat(person.style.getPropertyValue('--zoom') || 'NaN'),
        matrixA: new DOMMatrixReadOnly(getComputedStyle(person).transform).a,
        trackRatio: track.querySelector('i').getBoundingClientRect().width / track.getBoundingClientRect().width || 0,
        lines: document.querySelector('[data-headline]').innerText.split('\n'),
        headlineStyle: document.querySelector('[data-headline]').getAttribute('style'),
        eyebrow: document.querySelector('[data-side] .eyebrow').textContent,
        copy: document.querySelector('[data-side-text]').textContent.replace(/\s+/g, ' ').trim(),
        dark: document.querySelector('[data-nav]').classList.contains('dark'),
        swap: document.querySelector('[data-headline]').classList.contains('swap') || document.querySelector('[data-side]').classList.contains('swap'),
        lit: words.filter((w) => w.classList.contains('lit')).length,
        expLit: Math.round(k * words.length),
        wordCount: words.length,
      };
    });
    const p = Math.max(0, Math.min(1, -s.top / s.span));
    assert.ok(Math.abs(s.p - p) < 1e-9, `p at y=${y}`);
    assert.equal(s.frame, `FRAME ${String(Math.round(1 + p * 119)).padStart(3, '0')} / 120`, `frame at y=${y}`);
    const zoom = 1 + p * 0.06;
    assert.ok(Math.abs(s.zoom - zoom) < 1e-9, `zoom at y=${y}`);
    assert.ok(Math.abs(s.matrixA - zoom) < 1e-3, `matrix zoom at y=${y}: ${s.matrixA} vs ${zoom}`);
    assert.ok(Math.abs(s.trackRatio - p) < 0.006, `track ratio at y=${y}: ${s.trackRatio} vs ${p}`);
    const stage = Math.min(2, Math.floor(p * 3 * 0.999));
    assert.deepEqual(s.lines, expected[stage].lines, `stage at y=${y}`);
    assert.equal(s.eyebrow, expected[stage].eyebrow);
    assert.equal(s.copy, expected[stage].copy);
    assert.equal(s.dark, s.bottom < 70, `nav dark at y=${y}`);
    assert.equal(s.swap, false, `swap settled at y=${y}`);
    assert.equal(s.lit, s.expLit, `lit words at y=${y}`);
    assert.equal(s.wordCount, 16);
    // Headline auto-fit: two lines, never wrapping, sized from the longest line.
    const longest = Math.max(expected[stage].lines[0].length, expected[stage].lines[1].length, 6);
    const fit = /^font-size: min\(([\d.]+)vw, ([\d.]+)vw, 150px\);$/.exec(s.headlineStyle || '');
    assert.ok(fit, `headline fit style: ${s.headlineStyle}`);
    assert.ok(Math.abs(parseFloat(fit[1]) - 40 / (longest * 0.6)) < 0.001, `headline first fit value: ${fit[1]} vs ${40 / (longest * 0.6)}`);
    assert.equal(fit[2], '7.4');
    if (y === 0) assert.equal(s.lit, 0);
    if (y === 2448) assert.ok(s.lit > 0 && s.lit < s.wordCount, 'statement is part-way lit at section entry');
    if (y === 2600) assert.equal(s.lit, 16);
  }

  // Lit words finish their colour transition to white; unlit words stay graphite.
  await page.evaluate(() => window.scrollTo(0, 2600));
  await page.waitForTimeout(500);
  let colors = await page.evaluate(() => [...document.querySelectorAll('[data-statement] span')].map((w) => getComputedStyle(w).color));
  assert.ok(colors.every((c) => c === 'rgb(255, 255, 255)'), 'all statement words white at full light');
  // Part-way up the statement: lit words have already turned white, unlit ones stay graphite.
  await scrollInstant(page, 2300);
  await page.waitForTimeout(500);
  let words = await page.evaluate(() => [...document.querySelectorAll('[data-statement] span')].map((w) => ({ lit: w.classList.contains('lit'), color: getComputedStyle(w).color })));
  assert.equal(words.filter((w) => w.lit).length, 6, 'six words lit at y=2300');
  assert.ok(words.filter((w) => w.lit).every((w) => w.color === 'rgb(255, 255, 255)'), 'lit words are white');
  assert.ok(words.filter((w) => !w.lit).every((w) => w.color === 'rgb(44, 44, 51)'), 'unlit words are graphite');
  assert.ok(words.slice(0, 6).every((w) => w.lit) && words.slice(6).every((w) => !w.lit), 'lit words form a prefix');
  await scrollInstant(page, 2100);
  await page.waitForTimeout(500);
  words = await page.evaluate(() => [...document.querySelectorAll('[data-statement] span')].map((w) => ({ lit: w.classList.contains('lit'), color: getComputedStyle(w).color })));
  assert.ok(words.every((w) => !w.lit && w.color === 'rgb(44, 44, 51)'), 'all statement words graphite once scrolled above the light zone');
  await scrollInstant(page, 0);

  // Explicit threshold checks around the hero -> dark handoff.
  await scrollInstant(page, 2378);
  await page.waitForTimeout(60);
  const navAt = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ dark: document.querySelector('[data-nav]').classList.contains('dark'), bottom: document.querySelector('[data-scrub]').getBoundingClientRect().bottom })))));
  await scrollInstant(page, 2377);
  let navState = await navAt();
  assert.ok(Math.abs(navState.bottom - 71) < 0.01, `hero bottom at 2377: ${navState.bottom}`);
  assert.equal(navState.dark, false, 'nav is light while the hero bottom is 71px from the top');
  await scrollInstant(page, 2378);
  navState = await navAt();
  assert.ok(Math.abs(navState.bottom - 70) < 0.01, `hero bottom at 2378: ${navState.bottom}`);
  assert.equal(navState.dark, false, 'threshold is strictly less than 70px');
  await scrollInstant(page, 2379);
  navState = await navAt();
  assert.ok(Math.abs(navState.bottom - 69) < 0.01, `hero bottom at 2379: ${navState.bottom}`);
  assert.equal(navState.dark, true, 'nav turns dark once the hero bottom passes 70px');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('hero stage handoff: blur/fade out, text swap at 260ms, blur/fade back in', async () => {
  const { ctx, page, errors } = await openPage();
  // Sample the swap from inside the page, frame by frame, so the timeline is exact
  // regardless of how slow outside evaluate round-trips are.
  const samples = await page.evaluate(() => new Promise((resolve) => {
    const H = document.querySelector('[data-headline]');
    const S = document.querySelector('[data-side]');
    const sideText = document.querySelector('[data-side-text]');
    const log = [];
    const t0 = performance.now();
    document.documentElement.classList.add('instant');
    window.scrollTo(0, 700);
    const loop = () => {
      const sp = H.querySelector('span');
      const cs = getComputedStyle(sp);
      const eb = S.querySelector('.eyebrow');
      const ebs = getComputedStyle(eb);
      log.push({
        t: performance.now() - t0,
        text: H.innerText, eyebrow: eb.textContent, sideText: sideText.textContent,
        hSwap: H.classList.contains('swap'), sSwap: S.classList.contains('swap'),
        opacity: parseFloat(cs.opacity), filter: cs.filter, transform: cs.transform,
        eyebrowOpacity: parseFloat(ebs.opacity), eyebrowFilter: ebs.filter,
      });
      if (performance.now() - t0 < 1300) requestAnimationFrame(loop);
      else resolve(log);
    };
    requestAnimationFrame(loop);
  }));

  const firstSwap = samples.find((s) => s.hSwap);
  assert.ok(firstSwap, 'swap class applied after scrolling into the next stage');
  assert.equal(firstSwap.sSwap, true);
  assert.equal(firstSwap.text, 'CREATIVE\nDEVELOPER', 'old headline stays while fading out');

  const oldFade = samples.filter((s) => s.text === 'CREATIVE\nDEVELOPER' && s.hSwap);
  assert.ok(oldFade.length >= 2, `old copy fade observed on ${oldFade.length} frames`);
  assert.ok(oldFade.some((s) => s.opacity < 0.9 && s.opacity > 0), 'old headline fades out');
  assert.ok(oldFade.some((s) => s.eyebrowOpacity < 0.9 && s.eyebrowOpacity > 0), 'side copy fades out');
  assert.ok(oldFade.some((s) => s.filter.startsWith('blur(') && s.filter !== 'blur(0px)'), 'headline blurs while fading');
  assert.ok(oldFade.some((s) => s.transform !== 'none'), 'headline shifts while fading');
  assert.ok(oldFade.every((s) => s.eyebrow === '// TURNING IDEAS INTO REALITY' && s.sideText.startsWith('Read, plan, code')), 'old side copy stays until the swap');

  const newSamples = samples.filter((s) => s.text === 'PYTHON\nDEVELOPER');
  assert.ok(newSamples.length >= 5, `new copy observed on ${newSamples.length} frames`);
  // Anything sampled between insertion and class removal is held in the hidden "out" state.
  const held = newSamples.filter((s) => s.hSwap);
  assert.ok(held.every((s) => s.opacity === 0 && s.filter === 'blur(14px)' && s.transform === 'matrix(1, 0, 0, 1, 0, 14)'), 'new copy inserted in the hidden out state');

  const firstIn = newSamples.find((s) => !s.hSwap);
  assert.ok(firstIn, 'swap class removed after the 260ms handoff');
  assert.equal(firstIn.sSwap, false);
  assert.equal(firstIn.eyebrow, '// BUILD SCALABLE APPLICATIONS');
  assert.match(firstIn.sideText, /^14 public repositories and 10 stars/);
  const handoff = firstIn.t - firstSwap.t;
  assert.ok(handoff >= 220 && handoff <= 460, `handoff delay ${handoff.toFixed(1)}ms (260ms timer + frame)`);
  assert.ok(firstIn.opacity < 0.6, `new headline transitions back in from low opacity: ${firstIn.opacity}`);
  assert.ok(firstIn.eyebrowOpacity < 0.75, `side copy transitions back in: ${firstIn.eyebrowOpacity}`);
  const ramp = newSamples.filter((s) => !s.hSwap && s.opacity > 0 && s.opacity < 1);
  assert.ok(ramp.length >= 3, `fade-in ramp frames: ${ramp.length}`);
  const inOrder = newSamples.filter((s) => !s.hSwap);
  for (let i = 1; i < inOrder.length; i++) assert.ok(inOrder[i].opacity >= inOrder[i - 1].opacity - 0.005, 'opacity returns monotonically');
  for (let i = 1; i < inOrder.length; i++) assert.ok(inOrder[i].eyebrowOpacity >= inOrder[i - 1].eyebrowOpacity - 0.005, 'side copy returns monotonically');
  // As it fades in, blur and offset relax back to zero.
  assert.ok(ramp.some((s) => s.filter.startsWith('blur(') && s.filter !== 'blur(0px)'), 'headline un-blurs while returning');
  assert.ok(ramp.some((s) => s.transform !== 'none'), 'headline settles into place');

  const last = samples[samples.length - 1];
  assert.equal(last.text, 'PYTHON\nDEVELOPER');
  assert.equal(last.hSwap, false);
  assert.equal(last.opacity, 1);
  assert.ok(last.filter === 'none' || last.filter === 'blur(0px)', `settled filter ${last.filter}`);
  assert.equal(last.transform, 'none');
  assert.equal(last.eyebrowOpacity, 1);
  assert.ok(last.eyebrowFilter === 'none' || last.eyebrowFilter === 'blur(0px)');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('anchors: smooth scrolling for nav, Hire Me and brand; instant class disables it', async () => {
  const { ctx, page, errors } = await openPage();
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'smooth');
  assert.equal(await page.evaluate(() => { document.documentElement.classList.add('instant'); const v = getComputedStyle(document.documentElement).scrollBehavior; document.documentElement.classList.remove('instant'); return v; }), 'auto');

  await page.locator('header nav a[href="#about"]').click();
  await page.waitForFunction(() => Math.abs(window.scrollY - document.querySelector('#about').offsetTop) < 2, null, { timeout: 4000 });
  await page.waitForTimeout(120);
  let pos = await page.evaluate(() => ({ y: scrollY, target: document.querySelector('#about').offsetTop, dark: document.querySelector('[data-nav]').classList.contains('dark') }));
  assert.ok(Math.abs(pos.y - pos.target) < 2, `about anchor ${pos.y} vs ${pos.target}`);
  assert.equal(pos.dark, true);

  await page.locator('.hire').click();
  await page.waitForFunction(() => Math.abs(window.scrollY - document.querySelector('#contact').offsetTop) < 2, null, { timeout: 4000 });
  await page.waitForTimeout(120);
  pos = await page.evaluate(() => ({ y: scrollY, target: document.querySelector('#contact').offsetTop, dark: document.querySelector('[data-nav]').classList.contains('dark') }));
  assert.ok(Math.abs(pos.y - pos.target) < 2, `contact anchor ${pos.y} vs ${pos.target}`);
  assert.equal(pos.dark, true);

  await page.locator('[data-brand]').click();
  await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 4000 });
  await page.waitForTimeout(150);
  pos = await page.evaluate(() => ({ y: scrollY, dark: document.querySelector('[data-nav]').classList.contains('dark') }));
  assert.equal(pos.y, 0);
  assert.equal(pos.dark, false);

  // Footer "View work →" also targets the carousel section.
  await scrollInstant(page, 7000);
  await page.waitForTimeout(100);
  await page.evaluate(() => document.documentElement.classList.remove('instant'));
  await page.locator('footer a[href="#work"]').click();
  await page.waitForFunction(() => Math.abs(window.scrollY - document.querySelector('#work').offsetTop) < 2, null, { timeout: 4000 });
  pos = await page.evaluate(() => ({ y: scrollY, target: document.querySelector('#work').offsetTop }));
  assert.ok(Math.abs(pos.y - pos.target) < 2, `work anchor ${pos.y} vs ${pos.target}`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 3. Reveals, counters, statement, glass spotlight, roadmap           */
/* ------------------------------------------------------------------ */
await step('reveals: IntersectionObserver stagger (0/90/180/270ms) and settled transforms', async () => {
  const { ctx, page, errors } = await openPage();
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('[data-statement] .lit')].length), 0);
  assert.equal(await page.evaluate(() => document.querySelector('#about .label').classList.contains('in')), false);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#about .label')).opacity), '0');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#about h2')).transform), 'matrix(1, 0, 0, 1, 0, 28)');

  await page.evaluate(() => {
    window.__riseTimes = {};
    const t0 = performance.now();
    const items = {
      aboutLabel: '#about .label', aboutH2: '#about h2',
      stat0: '#about .stat:nth-child(1)', stat1: '#about .stat:nth-child(2)', stat2: '#about .stat:nth-child(3)', stat3: '#about .stat:nth-child(4)',
      expLabel: '#expertise .label', expH2: '#expertise h2',
      skill0: '#expertise .skill:nth-child(1)', skill1: '#expertise .skill:nth-child(2)', skill2: '#expertise .skill:nth-child(3)', skill3: '#expertise .skill:nth-child(4)',
    };
    for (const [key, sel] of Object.entries(items)) {
      const el = document.querySelector(sel);
      new MutationObserver(() => {
        if (!(key in window.__riseTimes) && el.classList.contains('in')) window.__riseTimes[key] = performance.now() - t0;
      }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });

  await scrollInstant(page, 2600);
  await page.waitForTimeout(1750);
  let times = await page.evaluate(() => window.__riseTimes);
  for (const k of ['aboutLabel', 'aboutH2', 'stat0', 'stat1', 'stat2', 'stat3']) assert.ok(k in times, `${k} revealed`);
  assert.ok(times.aboutH2 - times.aboutLabel >= 55 && times.aboutH2 - times.aboutLabel <= 145, `about label->h2 stagger ${times.aboutH2 - times.aboutLabel}`);
  const statGaps = [times.stat1 - times.stat0, times.stat2 - times.stat0, times.stat3 - times.stat0];
  [90, 180, 270].forEach((expectedGap, i) => {
    assert.ok(statGaps[i] >= expectedGap - 40 && statGaps[i] <= expectedGap + 55, `stat stagger ${expectedGap}: got ${statGaps[i]}`);
  });
  const settledAbout = await page.evaluate(() => {
    const els = ['#about .label', '#about h2', ...['1', '2', '3', '4'].map((n) => `#about .stat:nth-child(${n})`)].map((s) => document.querySelector(s));
    return els.map((el) => ({ in: el.classList.contains('in'), opacity: getComputedStyle(el).opacity, transform: getComputedStyle(el).transform, transition: getComputedStyle(el).transitionDuration }));
  });
  assert.ok(settledAbout.every((x) => x.in && x.opacity === '1' && x.transform === 'none'));
  assert.ok(settledAbout.every((x) => x.transition.split(',').map((v) => v.trim()).join(',') === '0.9s,0.9s'), `rise transition: ${settledAbout[0].transition}`);
  assert.equal(await page.evaluate(() => document.querySelector('#expertise .label').classList.contains('in')), false, 'expertise still below viewport');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#expertise .label')).opacity), '0');

  await scrollInstant(page, 3320);
  await page.waitForTimeout(1750);
  times = await page.evaluate(() => window.__riseTimes);
  for (const k of ['expLabel', 'expH2', 'skill0', 'skill1', 'skill2', 'skill3']) assert.ok(k in times, `${k} revealed`);
  assert.ok(times.expH2 - times.expLabel >= 55 && times.expH2 - times.expLabel <= 145, `expertise label->h2 stagger ${times.expH2 - times.expLabel}`);
  const skillGaps = [times.skill1 - times.skill0, times.skill2 - times.skill0, times.skill3 - times.skill0];
  [90, 180, 270].forEach((expectedGap, i) => {
    assert.ok(skillGaps[i] >= expectedGap - 40 && skillGaps[i] <= expectedGap + 55, `skill stagger ${expectedGap}: got ${skillGaps[i]}`);
  });
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('#expertise .rise')].every((el) => el.classList.contains('in') && getComputedStyle(el).opacity === '1')));
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('stats: counters idle until visible, then ease out over 1.4s to exact values', async () => {
  const { ctx, page, errors } = await openPage();
  const readStats = () => page.evaluate(() => [...document.querySelectorAll('#about .stat b')].map((b) => b.textContent));
  await page.waitForTimeout(450);
  assert.deepEqual(await readStats(), ['0', '0', '0', '0']);
  await scrollInstant(page, 2600);
  await page.waitForTimeout(180);
  const s1 = (await readStats()).map(num);
  await page.waitForTimeout(350);
  const s2 = (await readStats()).map(num);
  await page.waitForTimeout(1150);
  const s3 = await readStats();
  const finals = [14, 10, 5, 1701];
  s1.forEach((v, i) => assert.ok(v > 0 && v < finals[i], `first sample stat ${i}: ${v}`));
  s2.forEach((v, i) => assert.ok(v > s1[i] && v < finals[i], `second sample stat ${i}: ${s1[i]} -> ${v}`));
  assert.deepEqual(s3, ['14', '10', '5', '1,701']);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#about .stat span')].map((s) => s.textContent)), ['Public repositories', 'GitHub stars', 'Followers', 'Contributions this year']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('expertise cards: copy, responsive columns, pointer-following glass spotlight', async () => {
  const { ctx, page, errors } = await openPage();
  await scrollInstant(page, 3320);
  await page.waitForTimeout(1750);
  const cards = await page.evaluate(() => [...document.querySelectorAll('#expertise .skill')].map((el) => ({
    small: el.querySelector('small').textContent, glyph: el.querySelector('.glyph').textContent,
    h3: el.querySelector('h3').textContent, p: el.querySelector('p').textContent,
    radius: getComputedStyle(el).borderRadius, border: getComputedStyle(el).borderColor,
  })));
  assert.deepEqual(cards.map((c) => c.small), ['01 / 04', '02 / 04', '03 / 04', '04 / 04']);
  assert.ok(cards.every((c) => c.glyph === '{ }'));
  assert.deepEqual(cards.map((c) => c.h3), ['Python', 'HTML', 'JavaScript', 'CSS']);
  assert.deepEqual(cards.map((c) => c.p), [
    '1 featured project, including Titan Scanner.',
    '2 featured projects, including Austine Tech Innovation Hub.',
    '2 featured projects, including Maziwa Hub Task 1.',
    'Day-to-day in my open-source work.',
  ]);
  assert.ok(cards.every((c) => c.radius === '24px' && c.border === 'rgba(255, 255, 255, 0.09)'));
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-skills]')).gridTemplateColumns.split(' ').length), 4);

  const box0 = await page.locator('#expertise .skill').nth(0).boundingBox();
  const px0 = box0.x + box0.width * 0.32;
  const py0 = box0.y + box0.height * 0.42;
  await page.mouse.move(px0, py0);
  await page.waitForTimeout(60);
  const spot0 = await page.evaluate(() => {
    const g = document.querySelector('#expertise .skill');
    const cs = getComputedStyle(g, '::before');
    return { mx: parseFloat(g.style.getPropertyValue('--mx')), my: parseFloat(g.style.getPropertyValue('--my')), bg: cs.backgroundImage, pos: cs.position, pe: cs.pointerEvents };
  });
  assert.ok(Math.abs(spot0.mx - box0.width * 0.32) < 1 && Math.abs(spot0.my - box0.height * 0.42) < 1, `spotlight ${spot0.mx},${spot0.my}`);
  assert.ok(spot0.bg.includes('radial-gradient(420px at'), spot0.bg);
  assert.ok(!spot0.bg.includes('-500px'), 'spotlight moved off default');
  assert.equal(spot0.pos, 'absolute');
  assert.equal(spot0.pe, 'none');

  const box1 = await page.locator('#expertise .skill').nth(1).boundingBox();
  await page.mouse.move(box1.x + box1.width * 0.6, box1.y + box1.height * 0.5);
  await page.waitForTimeout(60);
  const spotAfter = await page.evaluate(() => [...document.querySelectorAll('#expertise .skill')].slice(0, 2).map((g) => ({ mx: g.style.getPropertyValue('--mx'), my: g.style.getPropertyValue('--my') })));
  assert.equal(parseFloat(spotAfter[0].mx), spot0.mx);
  assert.equal(parseFloat(spotAfter[0].my), spot0.my);
  assert.ok(Math.abs(parseFloat(spotAfter[1].mx) - box1.width * 0.6) < 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('roadmap: three stops, grouped skills and 5s travelling light', async () => {
  const { ctx, page, errors } = await openPage();
  await scrollInstant(page, 4930);
  await page.waitForTimeout(1750);
  const road = await page.evaluate(() => {
    const r = document.querySelector('[data-road]');
    const stops = [...r.querySelectorAll('.stop')].map((s) => ({ small: s.querySelector('small').textContent, h3: s.querySelector('h3').textContent, chips: [...s.querySelectorAll('.chip')].map((c) => c.textContent), in: s.classList.contains('in') }));
    const after = getComputedStyle(r, '::after');
    const before = getComputedStyle(r, '::before');
    return {
      stops, cols: getComputedStyle(r).gridTemplateColumns.split(' ').length,
      after: { content: after.content, name: after.animationName, duration: after.animationDuration, timing: after.animationTimingFunction, iter: after.animationIterationCount, left: parseFloat(after.left), width: after.width, height: after.height, radius: after.borderRadius, bg: after.backgroundImage, filter: after.filter },
      before: { height: before.height, bg: before.backgroundImage },
      labelIn: document.querySelector('#roadmap .label').classList.contains('in'), h2In: document.querySelector('#roadmap h2').classList.contains('in'),
    };
  });
  assert.equal(road.stops.length, 3);
  assert.deepEqual(road.stops.map((s) => s.small), ['STAGE 01', 'STAGE 02', 'STAGE 03']);
  assert.deepEqual(road.stops.map((s) => s.h3), ['Languages', 'Frontend', 'Infra & tools']);
  assert.deepEqual(road.stops.map((s) => s.chips), [['Python', 'JavaScript'], ['HTML', 'CSS'], ['PowerShell']]);
  assert.ok(road.stops.every((s) => s.in));
  assert.equal(road.cols, 3);
  assert.equal(road.labelIn, true);
  assert.equal(road.h2In, true);
  assert.equal(road.after.content, '""');
  assert.equal(road.after.name, 'travel');
  assert.equal(road.after.duration, '5s');
  assert.equal(road.after.timing, 'linear');
  assert.equal(road.after.iter, 'infinite');
  assert.equal(road.after.height, '5px');
  assert.equal(road.after.radius, '5px');
  assert.equal(road.after.filter, 'blur(1px)');
  assert.ok(road.after.bg.includes('rgb(109, 94, 252)'), road.after.bg);
  assert.ok(road.before.bg.includes('linear-gradient'));
  const left1 = road.after.left;
  await page.waitForTimeout(420);
  const left2 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-road]'), '::after').left));
  assert.ok(Math.abs(left2 - left1) > 15, `travel light moved: ${left1} -> ${left2}`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 4. Project rail                                                     */
/* ------------------------------------------------------------------ */
await step('projects: data, gradient-initial art, snap rail, arrows, drag and hover lift', async () => {
  const { ctx, page, errors } = await openPage();
  await scrollInstant(page, 4000);
  await page.waitForTimeout(1750);
  const info = await page.evaluate(() => {
    const rail = document.querySelector('[data-rail]');
    const cs = getComputedStyle(rail);
    const cards = [...rail.querySelectorAll('.project')];
    return {
      headIn: [...document.querySelectorAll('#work .rise')].every((e) => e.classList.contains('in') && getComputedStyle(e).opacity === '1'),
      rail: { sl: rail.scrollLeft, sw: rail.scrollWidth, cw: rail.clientWidth, padL: cs.paddingLeft, gap: cs.gap, snap: cs.scrollSnapType, overflowX: cs.overflowX, display: cs.display, cursor: cs.cursor, scrollbar: cs.scrollbarWidth },
      cards: cards.map((c) => ({
        href: c.getAttribute('href'), target: c.getAttribute('target'), rel: c.getAttribute('rel'), langVar: c.style.getPropertyValue('--lang'),
        projectNo: c.querySelector('.row small').textContent, chip: c.querySelector('.chip')?.textContent.trim() || null,
        initial: c.querySelector('.visual b')?.textContent || null, star: c.querySelector('.visual span').textContent,
        h3: c.querySelector('h3').textContent, p: c.querySelector('p').textContent,
        tags: [...c.querySelectorAll('.tags span')].map((s) => s.textContent), code: [c.querySelector('.code span').textContent, c.querySelector('.code em').textContent],
        hasPic: c.querySelector('.visual').classList.contains('has-pic'), shots: c.querySelectorAll('.shot').length,
        width: Math.round(c.getBoundingClientRect().width * 100) / 100, snapAlign: getComputedStyle(c).scrollSnapAlign,
      })),
    };
  });
  assert.equal(info.headIn, true);
  assert.deepEqual(info.rail, { sl: 0, sw: 3026, cw: 1536, padL: '148px', gap: '18px', snap: 'x mandatory', overflowX: 'auto', display: 'flex', cursor: 'grab', scrollbar: 'none' });
  assert.equal(info.cards.length, 6);
  const expected = [
    ['Titan Scanner', 'Python', 'Ti', '★ 3', ['Python'], '#3572A5'],
    ['Maziwa Hub Task 1', 'JavaScript', 'Ma', '★ 2', ['JavaScript'], '#f1e05a'],
    ['Task1', 'JavaScript', 'Ta', '★ 1', ['JavaScript'], '#f1e05a'],
    ['Austine Tech Innovation Hub', 'HTML', 'Au', '★ 1', ['HTML'], '#e34c26'],
    ['Demo 1', 'HTML', 'De', '★ 1', ['HTML', '1 forks'], '#e34c26'],
    ['Potential Meme', null, 'Po', '★ 1', [], 'var(--accent)'],
  ];
  info.cards.forEach((c, i) => {
    const [title, chip, initial, star, tags, lang] = expected[i];
    assert.equal(c.projectNo, `// PROJECT 0${i + 1}`);
    assert.equal(c.h3, title);
    assert.equal(c.chip, chip);
    assert.equal(c.initial, initial);
    assert.equal(c.star, star);
    assert.deepEqual(c.tags, tags);
    assert.equal(c.langVar, lang);
    assert.equal(c.hasPic, false);
    assert.equal(c.shots, 0);
    assert.equal(c.target, '_blank');
    assert.match(c.rel, /\bnoopener\b/);
    assert.equal(c.width, 440);
    assert.equal(c.snapAlign, 'center');
    assert.equal(c.code[0], 'CODE →');
    assert.ok(c.href.startsWith('https://github.com/Greenbird122/'));
  });
  assert.deepEqual(info.cards.map((c) => c.href), [
    'https://github.com/Greenbird122/Titan-Scanner', 'https://github.com/Greenbird122/Maziwa-Hub-Task-1', 'https://github.com/Greenbird122/Task1',
    'https://github.com/Greenbird122/Austine-Tech-Innovation-Hub', 'https://github.com/Greenbird122/Demo-1', 'https://github.com/Greenbird122/potential-meme',
  ]);
  assert.deepEqual(info.cards.map((c) => c.p), [
    'A DAST that has grown to be an autonomous red team tester.',
    'A Project entailing debugging and optimizing code that was defective written by a prior developer.',
    'Task one of the BIT 3120 practical CAT',
    'Open source on GitHub.', 'Open source on GitHub.', 'Open source on GitHub.',
  ]);
  assert.deepEqual(info.cards.map((c) => c.code[1]), ['Titan-Scanner', 'Maziwa-Hub-Task-1', 'Task1', 'Austine-Tech-Innovation-Hub', 'Demo-1', 'potential-meme']);

  // Hover lift on the first card.
  const first = page.locator('[data-rail] .project').first();
  const fb = await first.boundingBox();
  await page.mouse.move(fb.x + fb.width / 2, fb.y + Math.min(fb.height / 2, 190));
  await page.waitForTimeout(560);
  const hover = await page.evaluate(() => { const c = document.querySelector('[data-rail] .project'); const cs = getComputedStyle(c); return { transform: cs.transform, border: cs.borderColor }; });
  assert.equal(hover.transform, 'matrix(1, 0, 0, 1, 0, -6)');
  assert.equal(hover.border, 'rgba(255, 255, 255, 0.22)');
  await page.mouse.move(8, 700);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-rail] .project')).transform), 'none');

  const railLeft = () => page.evaluate(() => Math.round(document.querySelector('[data-rail]').scrollLeft));
  await page.locator('[data-next]').click();
  await page.waitForTimeout(900);
  assert.ok(Math.abs(await railLeft() - 516) <= 3, `next snap: ${await railLeft()}`);
  await page.locator('[data-prev]').click();
  await page.waitForTimeout(900);
  assert.ok(Math.abs(await railLeft() - 58) <= 3, `prev snap: ${await railLeft()}`);
  await page.locator('[data-prev]').click();
  await page.waitForTimeout(900);
  assert.equal(await railLeft(), 0, 'back to the start');
  // Left arrow at the start stays clamped.
  await page.locator('[data-prev]').click();
  await page.waitForTimeout(700);
  assert.equal(await railLeft(), 0);

  // Four "next" clicks travel through the rest of the rail to the end.
  for (let i = 0; i < 4; i++) { await page.locator('[data-next]').click(); await page.waitForTimeout(800); }
  assert.ok(Math.abs(await railLeft() - 1490) <= 3, `end of rail: ${await railLeft()}`);
  // Reset to the start so the next arrow click travels one card from zero.
  await page.evaluate(() => { const r = document.querySelector('[data-rail]'); r.style.scrollSnapType = 'none'; r.scrollLeft = 0; r.style.scrollSnapType = ''; });
  await page.waitForTimeout(350);
  assert.equal(await railLeft(), 0);

  // Bring the whole rail (including its bottom padding) into the viewport for pointer tests.
  await scrollInstant(page, await page.evaluate(() => document.querySelector('#work').offsetTop + 150));
  await page.waitForTimeout(250);
  await page.locator('[data-next]').click();
  await page.waitForTimeout(900);
  assert.ok(Math.abs(await railLeft() - 516) <= 3, `centered on a card: ${await railLeft()}`);

  // Drag from the rail's bottom padding: pointerdown, move (rail scrolls 1:1, grabbing cursor,
  // snap disabled) and release (snap re-enabled, springs to the nearest card centre).
  const railBox = await page.locator('[data-rail]').boundingBox();
  const dragY = Math.min(railBox.y + railBox.height - 6, 714);
  const dragX = railBox.x + 400;
  assert.ok(dragY > railBox.y && dragY < railBox.y + railBox.height && dragY < 720, `drag point ${dragY} inside visible rail`);
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX - 180, dragY, { steps: 12 });
  await page.waitForTimeout(80);
  const duringDrag = await page.evaluate(() => { const r = document.querySelector('[data-rail]'); return { dragging: r.classList.contains('dragging'), sl: r.scrollLeft, snap: getComputedStyle(r).scrollSnapType, cursor: getComputedStyle(r).cursor }; });
  assert.equal(duringDrag.dragging, true);
  assert.equal(duringDrag.snap, 'none');
  assert.equal(duringDrag.cursor, 'grabbing');
  assert.ok(Math.abs(duringDrag.sl - (516 + 180)) <= 5, `drag scrollLeft ${duringDrag.sl} tracks the pointer 1:1`);
  await page.mouse.up();
  await page.waitForTimeout(950);
  const afterDrag = await page.evaluate(() => { const r = document.querySelector('[data-rail]'); return { dragging: r.classList.contains('dragging'), sl: r.scrollLeft, snap: getComputedStyle(r).scrollSnapType }; });
  assert.equal(afterDrag.dragging, false);
  assert.equal(afterDrag.snap, 'x mandatory');
  assert.ok(Math.abs(afterDrag.sl - 516) <= 3, `drag release snaps to nearest card centre: ${afterDrag.sl}`);

  // Dragging across a card suppresses the click that would otherwise open the project.
  // Native anchor dragging is cancelled here so the pointer sequence reaches the rail handler.
  let popups = 0;
  ctx.on('page', () => popups++);
  await page.evaluate(() => {
    const r = document.querySelector('[data-rail]');
    window.__clicks = [];
    window.__preventNav = false;
    r.addEventListener('dragstart', (e) => e.preventDefault());
    r.addEventListener('click', (e) => {
      window.__clicks.push({ prevented: e.defaultPrevented, where: e.target.closest('.project') ? 'card' : e.target.className });
      if (window.__preventNav) e.preventDefault();
    });
  });
  const cardY = railBox.y + 200;
  const before = await railLeft();
  await page.mouse.move(railBox.x - 516 + 1064 + 150, cardY); // inside the centred third card
  await page.mouse.down();
  await page.mouse.move(railBox.x - 516 + 1064 + 250, cardY, { steps: 12 });
  await page.waitForTimeout(80);
  const duringCardDrag = await page.evaluate(() => { const r = document.querySelector('[data-rail]'); return { dragging: r.classList.contains('dragging'), sl: r.scrollLeft }; });
  assert.equal(duringCardDrag.dragging, true);
  assert.ok(Math.abs(duringCardDrag.sl - (before - 100)) <= 5, `card drag scrollLeft ${duringCardDrag.sl} from ${before}`);
  await page.mouse.up();
  await page.waitForTimeout(950);
  const cardDragResult = await page.evaluate(() => ({ sl: document.querySelector('[data-rail]').scrollLeft, clicks: window.__clicks, url: location.href }));
  assert.equal(cardDragResult.clicks.length, 1, 'release click fired once after the drag');
  assert.equal(cardDragResult.clicks[0].prevented, true, 'click suppressed after dragging');
  assert.equal(cardDragResult.clicks[0].where, 'card');
  assert.ok(Math.abs(cardDragResult.sl - before) <= 3, `card drag snaps back to the same centre: ${cardDragResult.sl}`);
  assert.equal(popups, 0, 'suppressed click did not open GitHub');
  assert.equal(cardDragResult.url, BASE);

  // The next ordinary click is not suppressed: pointerdown resets the drag flag and the
  // project link activates. Navigation is blocked by the test so no external request is made.
  await page.evaluate(() => { window.__preventNav = true; });
  await page.locator('[data-rail] .project').nth(2).click();
  await page.waitForTimeout(200);
  const afterClick = await page.evaluate(() => ({ clicks: window.__clicks, url: location.href }));
  assert.equal(afterClick.clicks.length, 2);
  assert.equal(afterClick.clicks[1].where, 'card');
  assert.equal(afterClick.clicks[1].prevented, false, 'ordinary click is allowed through to the link');
  assert.equal(popups, 0, 'test listener blocked navigation');
  assert.equal(afterClick.url, BASE);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 5. Contact payload and footer                                       */
/* ------------------------------------------------------------------ */
await step('contact: copy, links, live JSON preview, escaping, consent gate and submit fallback', async () => {
  const { ctx, page, errors } = await openPage({
    init: () => {
      window.__opened = [];
      window.open = (url, target, features) => { window.__opened.push({ url, target, features }); return null; };
    },
  });
  await scrollInstant(page, await page.evaluate(() => document.querySelector('#contact').offsetTop));
  await page.waitForTimeout(1750);
  const setup = await page.evaluate(() => ({
    ghost: document.querySelector('.ghost').textContent,
    ghostStroke: getComputedStyle(document.querySelector('.ghost')).webkitTextStrokeWidth,
    ghostColor: getComputedStyle(document.querySelector('.ghost')).color,
    labelIn: document.querySelector('#contact .label').classList.contains('in'),
    h2In: document.querySelector('#contact h2').classList.contains('in'),
    leadIn: document.querySelector('#contact .lead').classList.contains('in'),
    formIn: document.querySelector('#contact form').classList.contains('in'),
    h2: document.querySelector('#contact h2').textContent.replace(/\s+/g, ' ').trim(),
    lede: document.querySelector('[data-contact-lede]').textContent,
    links: [...document.querySelectorAll('[data-links] a')].map((a) => ({ label: a.querySelector('span').textContent, short: a.querySelectorAll('span')[1].textContent, href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') })),
    payload: document.querySelector('[data-payload]').textContent,
    initialDisabled: document.querySelector('[data-send]').disabled,
    initialCursor: getComputedStyle(document.querySelector('[data-send]')).cursor,
    initialOpacity: getComputedStyle(document.querySelector('[data-send]')).opacity,
  }));
  assert.equal(setup.ghost, 'CONTACT');
  assert.equal(setup.ghostStroke, '1px');
  assert.equal(setup.ghostColor, 'rgba(0, 0, 0, 0)');
  assert.deepEqual([setup.labelIn, setup.h2In, setup.leadIn, setup.formIn], [true, true, true, true]);
  assert.equal(setup.h2, "Let's build something remarkable");
  assert.equal(setup.lede, 'Have a role, a project or an idea? Ijakaa reads every message.');
  assert.deepEqual(setup.links, [
    { label: 'GitHub', short: 'github.com/greenbird122 ↗', href: 'https://github.com/greenbird122', target: '_blank', rel: 'noopener' },
    { label: 'Website', short: 'my-portifolio-six-pearl.vercel.app ↗', href: 'https://my-portifolio-six-pearl.vercel.app', target: '_blank', rel: 'noopener' },
  ]);
  assert.equal(setup.payload, '// payload_preview.json\n{\n  to: "Ijakaa",\n  sender: [Awaiting name],\n  email: [Awaiting email],\n  message: [Awaiting message]\n}');
  assert.equal(setup.initialDisabled, true);
  assert.equal(setup.initialCursor, 'not-allowed');
  assert.equal(setup.initialOpacity, '0.35');
  assert.deepEqual(errors, []);

  const send = page.locator('[data-send]');
  const payloadText = () => page.locator('[data-payload]').textContent();
  const payloadHtml = () => page.locator('[data-payload]').innerHTML();
  await page.fill('[name=name]', 'Ada Lovelace');
  await page.fill('[name=email]', 'ada@example.com');
  await page.fill('[name=message]', 'Hello <team> & "friends"');
  let txt = await payloadText();
  assert.equal(txt, '// payload_preview.json\n{\n  to: "Ijakaa",\n  sender: "Ada Lovelace",\n  email: "ada@example.com",\n  message: "Hello <team> & "friends""\n}');
  let html = await payloadHtml();
  assert.ok(html.includes('&lt;team&gt;') && html.includes('&amp;') && html.includes('&quot;') === false, 'payload escapes markup operators; quotes are safe in text nodes');
  assert.ok(html.includes('"Hello &lt;team&gt; &amp; "friends""'), 'typed value sits intact inside its JSON string');
  assert.ok(html.includes('<span class="k">sender</span>') && html.includes('<span class="v">'));
  assert.equal(await send.isDisabled(), true, 'consent still required');
  assert.equal(await page.locator('team').count(), 0, 'no injected element');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.payload')).whiteSpace), 'pre-wrap');

  await page.check('[data-consent]');
  assert.equal(await send.isDisabled(), false);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-send]')).cursor), 'pointer');
  const sb = await send.boundingBox();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-send]')).transform), 'matrix(1, 0, 0, 1, 0, -2)');
  await page.mouse.move(10, 10);

  await page.uncheck('[data-consent]');
  assert.equal(await send.isDisabled(), true);
  await page.fill('[name=message]', '   ');
  await page.check('[data-consent]');
  assert.equal(await send.isDisabled(), true, 'whitespace-only message is not sendable');
  await page.uncheck('[data-consent]');
  await page.fill('[name=message]', 'Available for the role.');
  await page.check('[data-consent]');
  assert.equal(await send.isDisabled(), false);

  // Clear a field back to its placeholder styling.
  await page.fill('[name=email]', '');
  txt = await payloadText();
  assert.ok(txt.includes('email: [Awaiting email]'));
  await page.fill('[name=email]', 'ada@example.com');

  await send.click();
  const submitted = await page.evaluate(() => ({ opened: window.__opened, label: document.querySelector('[data-send]').textContent, url: location.href }));
  assert.deepEqual(submitted.opened, [{ url: 'https://github.com/greenbird122', target: '_blank', features: 'noopener' }]);
  assert.equal(submitted.label, 'Opening GitHub…');
  assert.equal(submitted.url, BASE);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('footer: columns, referral credit, fitted giant name across resizes', async () => {
  const { ctx, page, errors } = await openPage();
  await scrollInstant(page, 7000);
  await page.waitForTimeout(1750);
  const footer = await page.evaluate(() => {
    const g = document.querySelector('.giant');
    const rg = document.createRange(); rg.selectNodeContents(g);
    const gr = g.getBoundingClientRect(); const tr = rg.getBoundingClientRect();
    const cols = [...document.querySelectorAll('.cols > div')].map((d) => ({ small: d.querySelector('small').textContent, text: d.querySelector('p,a').textContent, href: d.querySelector('a')?.getAttribute('href') || null }));
    const cs = getComputedStyle(g);
    return {
      cols, colsN: getComputedStyle(document.querySelector('.cols')).gridTemplateColumns.split(' ').length,
      giant: g.textContent, size: parseFloat(g.style.fontSize), rangeW: tr.width, boxW: gr.width, left: tr.left, right: tr.right, boxLeft: gr.left, boxRight: gr.right,
      bgClip: cs.webkitBackgroundClip || cs.backgroundClip, color: cs.color, weight: cs.fontWeight, transform: cs.textTransform, nowrap: cs.whiteSpace,
      copy: document.querySelector('[data-copy]').textContent,
      credit: { text: document.querySelector('[data-credit]').textContent, href: document.querySelector('[data-credit]').getAttribute('href'), target: document.querySelector('[data-credit]').getAttribute('target'), rel: document.querySelector('[data-credit]').getAttribute('rel') },
      fineJustify: getComputedStyle(document.querySelector('.fine')).justifyContent,
      footerBorder: getComputedStyle(document.querySelector('footer')).borderTopColor,
      footerPadTop: getComputedStyle(document.querySelector('footer')).paddingTop,
    };
  });
  assert.deepEqual(footer.cols, [
    { small: '// SYSTEM ARCHITECTURE', text: 'Python developer', href: null },
    { small: '// STATUS', text: 'Open to opportunities', href: null },
    { small: '// NAVIGATION', text: 'View work →', href: '#work' },
    { small: '// REGION', text: 'Kenya', href: null },
  ]);
  assert.equal(footer.colsN, 4);
  assert.equal(footer.giant, 'Ijakaa Paul');
  assert.equal(footer.size, 204.99);
  assert.ok(footer.rangeW <= footer.boxW + 0.6, `name fits: ${footer.rangeW} <= ${footer.boxW}`);
  assert.ok(footer.rangeW > footer.boxW * 0.95, `name fills its box: ${footer.rangeW} vs ${footer.boxW}`);
  assert.ok(footer.boxLeft >= 140 && footer.boxRight <= 1396, 'giant sits inside the 1240 wrap');
  assert.equal(footer.color, 'rgba(0, 0, 0, 0)');
  assert.equal(footer.bgClip, 'text');
  assert.equal(footer.weight, '900');
  assert.equal(footer.transform, 'uppercase');
  assert.equal(footer.nowrap, 'nowrap');
  assert.equal(footer.copy, `© ${YEAR} Ijakaa Paul`);
  assert.deepEqual(footer.credit, { text: 'Made with GitSkins · referral link', href: 'https://www.gitskins.com/r/greenbird122?to=%2Fportfolio%3Fref%3Dcreative-dev', target: '_blank', rel: 'noopener' });
  assert.equal(footer.fineJustify, 'space-between');
  assert.equal(footer.footerBorder, 'rgba(255, 255, 255, 0.09)');
  assert.equal(footer.footerPadTop, '90px');

  for (const [w, h] of [[1280, 800], [1024, 768], [900, 720], [390, 844], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const f = await page.evaluate(() => {
      const g = document.querySelector('.giant'); const rg = document.createRange(); rg.selectNodeContents(g);
      const tr = rg.getBoundingClientRect(); const gr = g.getBoundingClientRect();
      return { size: parseFloat(g.style.fontSize), rangeW: tr.width, boxW: gr.width, docW: document.documentElement.scrollWidth, innerW: innerWidth };
    });
    assert.ok(f.rangeW <= f.boxW + 0.6, `giant fits at ${w}: ${f.rangeW} vs ${f.boxW}`);
    assert.ok(f.size <= 280 && f.size > 20);
    assert.equal(f.docW, f.innerW, `no horizontal overflow at ${w}`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 6. Reduced motion                                                   */
/* ------------------------------------------------------------------ */
await step('prefers-reduced-motion: no boot, no animation/transitions, instant states', async () => {
  const { ctx, page, requests, errors } = await openPage({ reducedMotion: 'reduce', ready: false });
  await page.waitForTimeout(260);
  const early = await page.evaluate(() => {
    const boot = document.querySelector('[data-boot]');
    const rise = [...document.querySelectorAll('.rise')];
    const first = rise[0];
    return {
      bootInDom: !!boot, bootDisplay: boot ? getComputedStyle(boot).display : null,
      bodyClass: document.body.className,
      allRiseIn: rise.every((e) => e.classList.contains('in')), riseCount: rise.length,
      riseOpacity: getComputedStyle(first).opacity, riseTransform: getComputedStyle(first).transform, riseTransition: getComputedStyle(first).transitionDuration,
      pillTransition: getComputedStyle(document.querySelector('.pill')).transitionDuration,
      roadAnim: getComputedStyle(document.querySelector('[data-road]'), '::after').animationName,
      personZoom: document.querySelector('[data-person]').style.getPropertyValue('--zoom'),
      stats: [...document.querySelectorAll('#about .stat b')].map((b) => b.textContent),
    };
  });
  assert.equal(early.bootInDom, true, 'boot is scheduled for removal 1.2s later');
  assert.equal(early.bootDisplay, 'none');
  assert.ok(!/\bbooting\b/.test(early.bodyClass));
  assert.equal(early.allRiseIn, true);
  assert.ok(early.riseCount >= 18);
  assert.equal(early.riseOpacity, '1');
  assert.equal(early.riseTransform, 'none');
  assert.equal(early.riseTransition, '0s');
  assert.equal(early.pillTransition, '0s');
  assert.equal(early.roadAnim, 'none');
  assert.equal(early.personZoom, '');
  assert.deepEqual(early.stats, ['0', '0', '0', '0']);

  await scrollInstant(page, 1300);
  await page.waitForTimeout(100);
  const hero = await page.evaluate(() => {
    const H = document.querySelector('[data-headline]');
    const p = document.querySelector('[data-person]');
    const st = document.querySelector('[data-statement]');
    return {
      title: H.innerText, eyebrow: document.querySelector('[data-side] .eyebrow').textContent,
      frame: document.querySelector('[data-frame-no]').textContent,
      zoom: p.style.getPropertyValue('--zoom'), matrixA: new DOMMatrixReadOnly(getComputedStyle(p).transform).a,
      swap: H.classList.contains('swap'), lit: st.querySelectorAll('.lit').length, words: st.querySelectorAll('span').length,
      diamond: H.getAnimations().length === 0,
    };
  });
  assert.equal(hero.title, 'PYTHON\nENGINEER');
  assert.equal(hero.eyebrow, '// SHIPPING IN PUBLIC');
  assert.equal(hero.frame, 'FRAME 091 / 120');
  assert.equal(hero.zoom, '');
  assert.equal(hero.matrixA, 1);
  assert.equal(hero.swap, false);
  assert.equal(hero.lit, hero.words);
  assert.equal(hero.lit, 16);

  await scrollInstant(page, 2600);
  await page.waitForTimeout(160);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#about .stat b')].map((b) => b.textContent)), ['14', '10', '5', '1,701']);
  await page.waitForFunction(() => !document.querySelector('[data-boot]'), null, { timeout: 4000 });
  assert.equal(await page.evaluate(() => document.querySelector('[data-boot]')), null);
  assert.ok(requests.every((u) => u.startsWith(BASE)));
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ------------------------------------------------------------------ */
/* 7. Markup, accessibility & responsive / micro-interactions          */
/* ------------------------------------------------------------------ */
await step('semantics and attributes: title, landmarks, headings, labels, safe external links', async () => {
  const { ctx, page, errors } = await openPage();
  const sem = await page.evaluate(() => ({
    lang: document.documentElement.lang, title: document.title,
    desc: document.querySelector('meta[name=description]').content,
    viewport: document.querySelector('meta[name=viewport]').content,
    icon: document.querySelector('link[rel=icon]').getAttribute('href'),
    h1: [...document.querySelectorAll('h1')].map((h) => h.innerText),
    h2: [...document.querySelectorAll('h2')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()),
    sections: [...document.querySelectorAll('main > section')].map((s) => ({ id: s.id || null, cls: s.className, label: s.getAttribute('aria-label'), by: s.getAttribute('aria-labelledby') })),
    nav: { label: document.querySelector('header nav').getAttribute('aria-label'), links: [...document.querySelectorAll('header nav a')].map((a) => [a.textContent, a.getAttribute('href')]) },
    hire: [document.querySelector('.hire').textContent.replace(/\s+/g, ' ').trim(), document.querySelector('.hire').getAttribute('href')],
    ctas: [...document.querySelectorAll('.ctas a')].map((a) => [a.textContent.replace(/\s+/g, ' ').trim(), a.getAttribute('href')]),
    buttons: [...document.querySelectorAll('button')].map((b) => [b.textContent.trim(), b.getAttribute('aria-label'), b.type]),
    inputs: [...document.querySelectorAll('form input, form textarea')].map((el) => ({ tag: el.tagName, name: el.name, type: el.type, ph: el.placeholder, ac: el.autocomplete, rows: el.rows || null })),
    payloadLive: document.querySelector('[data-payload]').getAttribute('aria-live'),
    imgs: [...document.querySelectorAll('img')].map((i) => ({ alt: i.alt, src: i.getAttribute('src'), nw: i.naturalWidth, complete: i.complete })),
    extLinks: [...document.querySelectorAll('a[target="_blank"]')].map((a) => ({ href: a.getAttribute('href'), rel: a.getAttribute('rel') })),
    hiddenDecor: [...document.querySelectorAll('[aria-hidden="true"]')].length,
    sortedHrefTargets: [...document.querySelectorAll('section[aria-labelledby]')].every((s) => !!document.getElementById(s.getAttribute('aria-labelledby'))),
  }));
  assert.equal(sem.lang, 'en');
  assert.equal(sem.title, 'Ijakaa Paul · Portfolio');
  assert.equal(sem.desc, 'A developer portfolio built with GitSkins.');
  assert.equal(sem.viewport, 'width=device-width, initial-scale=1');
  assert.equal(sem.icon, 'assets/img/favicon.ico');
  assert.deepEqual(sem.h1, ['CREATIVE\nDEVELOPER']);
  assert.deepEqual(sem.h2, ['The person behind the commits', 'What I do best', 'Featured Engineering Projects', 'Core Execution Roadmap', "Let's build something remarkable"]);
  assert.deepEqual(sem.sections.map((s) => s.id), [null, 'about', 'expertise', 'work', 'roadmap', 'contact']);
  assert.equal(sem.sections[0].label, 'Introduction');
  assert.ok(sem.sortedHrefTargets);
  assert.equal(sem.nav.label, 'Sections');
  assert.deepEqual(sem.nav.links, [['Home', '#top'], ['About', '#about'], ['Expertise', '#expertise'], ['Projects', '#work'], ['Skills', '#roadmap'], ['Contact', '#contact']]);
  assert.deepEqual(sem.hire, ['Hire Me ↗', '#contact']);
  assert.deepEqual(sem.ctas, [['View My Work →', '#work'], ['Contact', '#contact']]);
  assert.deepEqual(sem.buttons, [['←', 'Previous project', 'button'], ['→', 'Next project', 'button'], ['Send message →', null, 'submit']]);
  assert.deepEqual(sem.inputs, [
    { tag: 'INPUT', name: 'name', type: 'text', ph: 'Your name', ac: 'name', rows: null },
    { tag: 'INPUT', name: 'email', type: 'email', ph: 'you@company.com', ac: 'email', rows: null },
    { tag: 'TEXTAREA', name: 'message', type: 'textarea', ph: 'Tell me about the role or project', ac: '', rows: 3 },
    { tag: 'INPUT', name: 'consent', type: 'checkbox', ph: '', ac: '', rows: null },
  ]);
  assert.equal(sem.payloadLive, 'polite');
  assert.equal(sem.imgs.length, 1);
  assert.deepEqual(sem.imgs[0], { alt: 'Ijakaa Paul, avatar', src: 'assets/img/avatar.png?s=720', nw: 420, complete: true });
  assert.equal(sem.extLinks.length, 9);
  assert.ok(sem.extLinks.every((l) => (l.rel || '').split(/\s+/).includes('noopener')));
  assert.ok(sem.hiddenDecor >= 5);
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('desktop styles & micro-interactions: blurred nav theme, pills, nav hover, hero layers', async () => {
  const { ctx, page, errors } = await openPage();
  const base = await page.evaluate(() => {
    const wrap = document.querySelector('header .wrap'); const cs = getComputedStyle(wrap);
    const heroWrap = document.querySelector('.hero-copy .wrap'); const hw = getComputedStyle(heroWrap);
    const person = document.querySelector('[data-person]');
    const img = person.querySelector('img');
    const headlineSpan = document.querySelector('[data-headline] span');
    const sticky = document.querySelector('.sticky');
    return {
      header: { pos: getComputedStyle(document.querySelector('header')).position, top: getComputedStyle(document.querySelector('header')).top, h: cs.height, radius: cs.borderRadius, bg: cs.backgroundColor, color: cs.color, border: cs.borderColor, backdrop: cs.backdropFilter || cs.webkitBackdropFilter, padL: cs.paddingLeft, padR: cs.paddingRight },
      wrapW: hw.width, wrapLeft: heroWrap.getBoundingClientRect().left,
      hire: { bg: getComputedStyle(document.querySelector('.hire')).backgroundColor, color: getComputedStyle(document.querySelector('.hire')).color, h: getComputedStyle(document.querySelector('.hire')).height, radius: getComputedStyle(document.querySelector('.hire')).borderRadius },
      hero: { h: document.querySelector('[data-scrub]').offsetHeight, stickyH: sticky.offsetHeight, stickyPos: getComputedStyle(sticky).position, stickyTop: getComputedStyle(sticky).top, bg: getComputedStyle(sticky).backgroundImage, grain: getComputedStyle(document.querySelector('.grain')).backgroundSize },
      person: { cls: person.className, h: person.getBoundingClientRect().height, bottom: innerHeight - person.getBoundingClientRect().bottom, radius: getComputedStyle(img).borderRadius, fit: getComputedStyle(img).objectFit, blend: getComputedStyle(person).mixBlendMode, transform: getComputedStyle(person).transform },
      headline: { bg: getComputedStyle(headlineSpan).backgroundImage, clip: getComputedStyle(headlineSpan).webkitBackgroundClip || getComputedStyle(headlineSpan).backgroundClip, fill: getComputedStyle(headlineSpan).webkitTextFillColor, lh: getComputedStyle(document.querySelector('[data-headline]')).lineHeight },
      side: { w: getComputedStyle(document.querySelector('.side')).width, top: getComputedStyle(document.querySelector('.side')).top },
      hint: { bottom: getComputedStyle(document.querySelector('.hint')).bottom, trackW: document.querySelector('[data-track]').getBoundingClientRect().width, trackH: getComputedStyle(document.querySelector('[data-track]')).height },
      ctas: { right: getComputedStyle(document.querySelector('.ctas')).right, bottom: getComputedStyle(document.querySelector('.ctas')).bottom, gap: getComputedStyle(document.querySelector('.ctas')).gap, pillH: getComputedStyle(document.querySelector('.pill')).height },
      frameNo: { top: getComputedStyle(document.querySelector('.frame-no')).top, right: getComputedStyle(document.querySelector('.frame-no')).right },
      noBooting: !document.body.classList.contains('booting'),
    };
  });
  assert.equal(base.header.pos, 'fixed');
  assert.equal(base.header.top, '18px');
  assert.equal(base.header.h, '58px');
  assert.equal(base.header.radius, '999px');
  assert.equal(base.header.bg, 'rgba(255, 255, 255, 0.62)');
  assert.equal(base.header.color, 'rgb(13, 13, 15)');
  assert.equal(base.header.border, 'rgba(0, 0, 0, 0.06)');
  assert.match(base.header.backdrop, /blur\(18px\) saturate\(1\.4\)/);
  assert.equal(base.header.padL, '22px');
  assert.equal(base.header.padR, '10px');
  assert.equal(base.wrapW, '1240px');
  assert.equal(base.wrapLeft, 148);
  assert.deepEqual(base.hire, { bg: 'rgb(13, 13, 15)', color: 'rgb(255, 255, 255)', h: '40px', radius: '999px' });
  assert.equal(base.hero.h, 2448);
  assert.equal(base.hero.stickyH, 720);
  assert.equal(base.hero.stickyPos, 'sticky');
  assert.equal(base.hero.stickyTop, '0px');
  assert.ok(base.hero.bg.includes('radial-gradient'));
  assert.equal(base.hero.grain, '3px 3px');
  assert.equal(base.person.cls, 'person avatar');
  assert.ok(Math.abs(base.person.h - 446.4) < 0.05, `avatar size ${base.person.h}`);
  assert.ok(Math.abs(base.person.bottom - 86.4) < 0.05, `avatar bottom ${base.person.bottom}`);
  assert.equal(base.person.radius, '50%');
  assert.equal(base.person.fit, 'cover');
  assert.equal(base.person.blend, 'normal');
  const personM = /^matrix\(1, 0, 0, 1, (-?[\d.]+), (-?[\d.]+)\)$/.exec(base.person.transform);
  assert.ok(personM, `person transform ${base.person.transform}`);
  assert.ok(Math.abs(parseFloat(personM[1]) + 446.4 / 2) < 0.02, `person centred: ${personM[1]} vs -223.2`);
  assert.equal(parseFloat(personM[2]), 0);
  assert.ok(base.headline.bg.includes('linear-gradient'));
  assert.equal(base.headline.clip, 'text');
  assert.equal(base.headline.fill, 'rgba(0, 0, 0, 0)');
  assert.equal(base.side.w, '300px');
  assert.ok(Math.abs(parseFloat(base.side.top) - 720 * 0.43) < 0.01, `side top ${base.side.top}`);
  assert.equal(base.hint.bottom, '34px');
  assert.equal(base.hint.trackW, 190);
  assert.equal(base.hint.trackH, '2px');
  assert.equal(base.ctas.right, '0px');
  assert.equal(base.ctas.bottom, '30px');
  assert.equal(base.ctas.gap, '10px');
  assert.equal(base.ctas.pillH, '52px');
  assert.equal(base.frameNo.top, '100px');
  assert.equal(base.frameNo.right, '0px');
  assert.equal(base.noBooting, true);

  // Nav hover.
  const navAbout = page.locator('header nav a[href="#about"]');
  assert.equal(await navAbout.evaluate((el) => getComputedStyle(el).opacity), '0.72');
  await navAbout.hover();
  await page.waitForTimeout(320);
  const navHover = await navAbout.evaluate((el) => ({ opacity: getComputedStyle(el).opacity, bg: getComputedStyle(el).backgroundColor, pad: getComputedStyle(el).padding, radius: getComputedStyle(el).borderRadius }));
  assert.deepEqual(navHover, { opacity: '1', bg: 'rgba(127, 127, 127, 0.12)', pad: '8px 13px', radius: '999px' });
  await page.mouse.move(8, 500);
  await page.waitForTimeout(300);
  assert.equal(await navAbout.evaluate((el) => getComputedStyle(el).opacity), '0.72');

  // Pill lift.
  const light = page.locator('.pill.light');
  const dark = page.locator('.pill.dark');
  await light.hover();
  await page.waitForTimeout(340);
  assert.equal(await light.evaluate((el) => getComputedStyle(el).transform), 'matrix(1, 0, 0, 1, 0, -2)');
  await dark.hover();
  await page.waitForTimeout(380);
  assert.equal(await dark.evaluate((el) => getComputedStyle(el).transform), 'matrix(1, 0, 0, 1, 0, -2)');
  assert.equal(await light.evaluate((el) => getComputedStyle(el).transform), 'none');
  await page.mouse.move(8, 500);

  // Nav theme swap to dark and back, including Hire button inversion.
  await scrollInstant(page, 2400);
  await page.waitForTimeout(520);
  const darkHeader = await page.evaluate(() => ({
    dark: document.querySelector('[data-nav]').classList.contains('dark'),
    bg: getComputedStyle(document.querySelector('header .wrap')).backgroundColor,
    color: getComputedStyle(document.querySelector('header .wrap')).color,
    border: getComputedStyle(document.querySelector('header .wrap')).borderColor,
    hireBg: getComputedStyle(document.querySelector('.hire')).backgroundColor,
    hireColor: getComputedStyle(document.querySelector('.hire')).color,
  }));
  assert.deepEqual(darkHeader, { dark: true, bg: 'rgba(16, 16, 19, 0.66)', color: 'rgb(255, 255, 255)', border: 'rgba(255, 255, 255, 0.09)', hireBg: 'rgb(255, 255, 255)', hireColor: 'rgb(13, 13, 15)' });
  await scrollInstant(page, 0);
  await page.waitForTimeout(520);
  const lightAgain = await page.evaluate(() => ({ dark: document.querySelector('[data-nav]').classList.contains('dark'), bg: getComputedStyle(document.querySelector('header .wrap')).backgroundColor, hireBg: getComputedStyle(document.querySelector('.hire')).backgroundColor }));
  assert.deepEqual(lightAgain, { dark: false, bg: 'rgba(255, 255, 255, 0.62)', hireBg: 'rgb(13, 13, 15)' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('mobile 390x844: compact nav-less hero, 70svh avatar, stacked grids, no overflow', async () => {
  const { ctx, page, errors } = await openPage({ viewport: { width: 390, height: 844 }, mobile: true });
  const m = await page.evaluate(() => {
    const wrap = document.querySelector('.hero-copy .wrap').getBoundingClientRect();
    const hello = document.querySelector('.hello').getBoundingClientRect();
    const H = document.querySelector('[data-headline]');
    const ctas = document.querySelector('.ctas').getBoundingClientRect();
    const pills = [...document.querySelectorAll('.ctas .pill')].map((p) => p.getBoundingClientRect().toJSON());
    const person = document.querySelector('[data-person]').getBoundingClientRect();
    const road = document.querySelector('[data-road]');
    const grid = (sel) => getComputedStyle(document.querySelector(sel)).gridTemplateColumns.split(' ').length;
    return {
      innerW: innerWidth, innerH: innerHeight, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight,
      navDisplay: getComputedStyle(document.querySelector('header nav')).display,
      sideDisplay: getComputedStyle(document.querySelector('.side')).display,
      hintDisplay: getComputedStyle(document.querySelector('.hint')).display,
      frameDisplay: getComputedStyle(document.querySelector('.frame-no')).display,
      headerWrap: (() => { const r = document.querySelector('header .wrap').getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height }; })(),
      wrap: { x: wrap.x, w: wrap.width, right: wrap.right },
      hello: { x: hello.x, right: hello.right, top: hello.top },
      helloNowrap: getComputedStyle(document.querySelector('.hello')).whiteSpace,
      hStyle: H.getAttribute('style'), hTop: getComputedStyle(H).top, hWidth: getComputedStyle(H).width, hSize: parseFloat(getComputedStyle(H).fontSize),
      hLines: H.innerText.split('\n'),
      ctas: { x: ctas.x, bottom: innerHeight - ctas.bottom, right: getComputedStyle(document.querySelector('.ctas')).right, left: getComputedStyle(document.querySelector('.ctas')).left, lastRight: pills[1].right, lastX: pills[0].x, widths: pills.map((p) => Math.round(p.width * 10) / 10) },
      person: { w: person.width, h: person.height, center: person.x + person.width / 2, bottomGap: innerHeight - person.bottom, top: person.top },
      statsCols: grid('#about .stats'), contactCols: grid('#contact .grid'), footerCols: grid('.cols'), skillCols: grid('#expertise .cards'),
      roadFlow: getComputedStyle(road).gridAutoFlow, roadCols: getComputedStyle(road).gridTemplateColumns.split(' ').length, roadBeforeDisplay: getComputedStyle(road, '::before').display, roadAfterDisplay: getComputedStyle(road, '::after').display,
      giantSize: parseFloat(document.querySelector('.giant').style.fontSize),
      docOverflowX: getComputedStyle(document.body).overflowX,
    };
  });
  assert.equal(m.innerW, 390);
  assert.equal(m.docW, 390);
  assert.equal(m.navDisplay, 'none');
  assert.equal(m.sideDisplay, 'none');
  assert.equal(m.hintDisplay, 'none');
  assert.equal(m.frameDisplay, 'none');
  assert.deepEqual(m.headerWrap, { x: 24, w: 342, h: 58 });
  assert.equal(m.wrap.x, 24);
  assert.equal(m.wrap.w, 342);
  assert.ok(Math.abs(m.hello.top - (0.16 * 844 - 26)) < 0.05, `hello top ${m.hello.top}`);
  assert.ok(Math.abs(m.hello.right - 366) < 0.6, `hello right ${m.hello.right}`);
  assert.equal(m.helloNowrap, 'nowrap');
  assert.equal(m.hStyle, 'font-size: min(17.7778vw, 13vw, 150px);');
  assert.ok(Math.abs(parseFloat(m.hTop) - 0.16 * 844) < 0.05, `headline top ${m.hTop}`);
  assert.equal(m.hWidth, '342px');
  assert.ok(Math.abs(m.hSize - 390 * 0.13) < 0.05, `mobile headline ${m.hSize}`);
  assert.deepEqual(m.hLines, ['CREATIVE', 'DEVELOPER']);
  assert.equal(m.ctas.x, 24);
  assert.equal(m.ctas.left, '0px');
  assert.ok(parseFloat(m.ctas.right) >= 0 && parseFloat(m.ctas.right) < 80, `leftover space right of CTAs: ${m.ctas.right}`);
  assert.ok(m.ctas.lastRight <= 390, `CTAs fit: ${m.ctas.lastRight}`);
  assert.equal(m.ctas.bottom, 26);
  assert.ok(Math.abs(m.person.h - Math.min(844 * 0.62, 620)) < 0.05, `avatar mobile height ${m.person.h}`);
  assert.ok(Math.abs(m.person.w - m.person.h) < 0.05);
  assert.ok(Math.abs(m.person.center - 195) < 0.6);
  assert.ok(Math.abs(m.person.bottomGap - 844 * 0.12) < 0.05);
  assert.equal(m.statsCols, 2);
  assert.equal(m.contactCols, 1);
  assert.equal(m.footerCols, 1);
  assert.equal(m.skillCols, 1);
  assert.equal(m.roadFlow, 'row');
  assert.equal(m.roadCols, 1);
  assert.equal(m.roadBeforeDisplay, 'none');
  assert.equal(m.roadAfterDisplay, 'none');
  assert.ok(m.giantSize > 20 && m.giantSize <= 280);
  assert.equal(m.docOverflowX, 'hidden');
  assert.deepEqual(errors, []);
  await ctx.close();
});

await step('responsive breakpoints: 960 mobile rules vs 961 desktop rules, no overflow across widths', async () => {
  const at960 = await openPage({ viewport: { width: 960, height: 800 } });
  const s960 = await at960.page.evaluate(() => ({
    nav: getComputedStyle(document.querySelector('header nav')).display, side: getComputedStyle(document.querySelector('.side')).display,
    hint: getComputedStyle(document.querySelector('.hint')).display, frame: getComputedStyle(document.querySelector('.frame-no')).display,
    stats: getComputedStyle(document.querySelector('.stats')).gridTemplateColumns.split(' ').length,
    contact: getComputedStyle(document.querySelector('.contact .grid')).gridTemplateColumns.split(' ').length,
    cols: getComputedStyle(document.querySelector('.cols')).gridTemplateColumns.split(' ').length,
    roadFlow: getComputedStyle(document.querySelector('[data-road]')).gridAutoFlow,
    personH: document.querySelector('[data-person]').getBoundingClientRect().height,
    docW: document.documentElement.scrollWidth, innerW: innerWidth,
    giant: (() => { const g = document.querySelector('.giant'); const rg = document.createRange(); rg.selectNodeContents(g); return { fs: parseFloat(g.style.fontSize), tw: rg.getBoundingClientRect().width, bw: g.getBoundingClientRect().width }; })(),
  }));
  assert.deepEqual(s960, { nav: 'none', side: 'none', hint: 'none', frame: 'none', stats: 2, contact: 1, cols: 1, roadFlow: 'row', personH: 496, docW: 960, innerW: 960, giant: s960.giant });
  assert.ok(s960.giant.tw <= s960.giant.bw + 0.6);
  assert.ok(s960.giant.fs > 100);
  assert.deepEqual(at960.errors, []);
  await at960.ctx.close();

  const at961 = await openPage({ viewport: { width: 961, height: 800 } });
  const s961 = await at961.page.evaluate(() => ({
    nav: getComputedStyle(document.querySelector('header nav')).display, side: getComputedStyle(document.querySelector('.side')).display,
    hint: getComputedStyle(document.querySelector('.hint')).display, frame: getComputedStyle(document.querySelector('.frame-no')).display,
    stats: getComputedStyle(document.querySelector('.stats')).gridTemplateColumns.split(' ').length,
    contact: getComputedStyle(document.querySelector('.contact .grid')).gridTemplateColumns.split(' ').length,
    cols: getComputedStyle(document.querySelector('.cols')).gridTemplateColumns.split(' ').length,
    roadFlow: getComputedStyle(document.querySelector('[data-road]')).gridAutoFlow,
    personH: document.querySelector('[data-person]').getBoundingClientRect().height,
    docW: document.documentElement.scrollWidth, innerW: innerWidth,
    giant: (() => { const g = document.querySelector('.giant'); const rg = document.createRange(); rg.selectNodeContents(g); return { fs: parseFloat(g.style.fontSize), tw: rg.getBoundingClientRect().width, bw: g.getBoundingClientRect().width }; })(),
    sectionPad: getComputedStyle(document.querySelector('#about')).padding,
  }));
  assert.equal(s961.nav, 'flex');
  assert.equal(s961.side, 'block');
  assert.equal(s961.hint, 'grid');
  assert.equal(s961.frame, 'block');
  assert.equal(s961.stats, 4);
  assert.equal(s961.contact, 2);
  assert.equal(s961.cols, 4);
  assert.equal(s961.roadFlow, 'column');
  assert.equal(s961.personH, 496);
  assert.equal(s961.docW, 961);
  assert.equal(s961.innerW, 961);
  assert.ok(s961.giant.tw <= s961.giant.bw + 0.6);
  assert.deepEqual(at961.errors, []);
  await at961.ctx.close();

  // Sweep common widths on one desktop page, resizing like a real browser.
  const sweepCtx = await browser.newContext({ viewport: { width: 1536, height: 720 } });
  const sweep = await sweepCtx.newPage();
  await sweep.goto(BASE, { waitUntil: 'domcontentloaded' });
  await sweep.waitForFunction(() => !document.querySelector('[data-boot]'), null, { timeout: 15000 });
  await sweep.evaluate(() => document.fonts.ready);
  await sweep.waitForTimeout(150);
  for (const [w, h] of [[320, 658], [340, 700], [360, 740], [366, 700], [375, 667], [390, 844], [430, 932], [768, 1024], [960, 800], [961, 800], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
    await sweep.setViewportSize({ width: w, height: h });
    await sweep.waitForTimeout(260);
    const r = await sweep.evaluate(() => {
      const g = document.querySelector('.giant'); const rg = document.createRange(); rg.selectNodeContents(g);
      const tw = rg.getBoundingClientRect().width; const bw = g.getBoundingClientRect().width;
      const head = document.querySelector('[data-headline]').getBoundingClientRect();
      const wrap = document.querySelector('.hero-copy .wrap').getBoundingClientRect();
      return { docW: document.documentElement.scrollWidth, innerW: innerWidth, giantFits: tw <= bw + 0.6, giantFs: parseFloat(g.style.fontSize), headRight: head.right, wrapRight: wrap.right, wrapLeft: wrap.left, docH: document.documentElement.scrollHeight };
    });
    assert.equal(r.docW, r.innerW, `document overflow at ${w}x${h}`);
    assert.equal(r.giantFits, true, `giant fits at ${w}x${h}`);
    assert.ok(r.giantFs > 15 && r.giantFs <= 280);
    assert.ok(r.wrapLeft >= 23.5 && r.wrapRight <= w - 23.5, `hero wrap fixed margins at ${w}`);
    assert.ok(r.docH > 5000, `page has full scroll length at ${w}: ${r.docH}`);
  }

  // Galaxy-class narrow screens (S9+ 320px, S8/S24 360px): the project heading wraps and
  // nothing overflows, so the page fits the phone at its real width instead of panning.
  for (const [w, h] of [[280, 653], [320, 658], [360, 740]]) {
    await sweep.setViewportSize({ width: w, height: h });
    await sweep.waitForTimeout(260);
    const r = await sweep.evaluate(() => {
      const g = document.querySelector('.giant'); const rg = document.createRange(); rg.selectNodeContents(g);
      const tw = rg.getBoundingClientRect().width; const bw = g.getBoundingClientRect().width;
      window.scrollTo(100, 0);
      const after = window.scrollX;
      window.scrollTo(0, 0);
      return { x: after, bodyOverflowX: getComputedStyle(document.body).overflowX, giantFits: tw <= bw + 0.6, giantFs: parseFloat(g.style.fontSize), docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, innerW: innerWidth };
    });
    assert.equal(r.bodyOverflowX, 'hidden');
    assert.equal(r.x, 0, `no sideways panning at ${w}`);
    assert.equal(r.docW, r.innerW, `document overflow at ${w}x${h}`);
    assert.equal(r.giantFits, true, `giant fits at ${w}`);
    assert.ok(r.giantFs > 15 && r.giantFs <= 280);
    assert.ok(r.docH > 5000);
  }
  await sweepCtx.close();
});

await step('network: every request made across all runs stayed on the local origin', async () => {
  assert.ok(allRequests.size >= 6, `resources requested: ${allRequests.size}`);
  assert.deepEqual([...allRequests].filter((u) => !u.startsWith(BASE)), [], 'no GitSkins API, fonts CDN, GitHub or other external hosts');
  assert.ok([...allRequests].some((u) => /assets\/js\/main\.js$/.test(u)));
  assert.ok([...allRequests].some((u) => /assets\/js\/profile-kit\.js$/.test(u)));
  assert.ok([...allRequests].some((u) => /assets\/data\/profile\.js$/.test(u)));
});

await browser.close();
const failed = results.filter((r) => !r.ok);
fs.mkdirSync(path.resolve('reference'), { recursive: true });
fs.writeFileSync(path.resolve('reference/test-report.json'), JSON.stringify({ when: new Date().toISOString(), total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length) process.exit(1);
