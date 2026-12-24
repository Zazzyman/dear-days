// Plays pages full screen, one sheet turning after another.

import { S, chapterPages, allPages, isBlank } from './store.js';
import { h, icon } from './util.js';
import { coverEl, pageEl, swipe } from './render.js';
import { openShow, calm as plain } from './scenes.js';

export function slidesFor({ chapterId, favs, from } = {}) {
  const page = p => ({ make: () => pageEl(p, { mode: 'slide' }), page: p, long: p.text.length + p.notes.reduce((n, x) => n + (x.until ? 0 : x.text.length), 0) + p.photos.length * 25 });
  if (favs) return allPages().filter(p => p.fav).map(page);
  const slides = [];
  if (!chapterId) slides.push({ make: () => h('div.slide-cover', null, coverEl()), long: 0, cover: true, brief: true });
  for (const c of S.chapters) {
    if (chapterId && c.id !== chapterId) continue;
    const pages = chapterPages(c.id).filter(p => !isBlank(p));
    if (!pages.length) continue;
    slides.push({ make: () => h('div.slide-chapter', null, h('h2', null, c.name)), long: 0, brief: true });
    slides.push(...pages.map(page));
  }
  if (from) slides.start = Math.max(0, slides.findIndex(s => s.page?.id === from));
  return slides;
}

export function play(slides) {
  if (!slides.length) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = h('div.show-stage');
  const count = h('span.show-count');
  const playBtn = h('button.round.big', { onclick: () => setPlaying(!playing) });
  const bar = h('div.show-bar', null,
    h('button.round', { 'aria-label': 'Previous page', onclick: () => go(-1) }, icon('back')),
    playBtn,
    h('button.round', { 'aria-label': 'Next page', onclick: () => go(1) }, icon('next')),
    h('button.round', { 'aria-label': 'Close the slideshow', onclick: () => dlg.close() }, icon('close')));
  const line = h('i'), dlg = h('dialog.show', { 'aria-label': 'Slideshow' }, stage, h('div.show-line', { 'aria-hidden': 'true' }, line), count, bar);
  let i = slides.start || 0, playing = true, timer, hideTimer, leaf, busy = false, lock, scroller;

  const build = n => {
    const inner = h('div.leaf-in', null, slides[n].make());
    return h('div.leaf', { class: slides[n].cover ? 'on-desk' : '' }, inner, h('div.shade'));
  };
  // While a page is up, its photos drift a touch closer.
  const breathe = () => {
    const pics = [...leaf.querySelectorAll('.page:not(.l-months) .frame img')];
    if (!calm && pics.length <= 4) pics.forEach((im, k) => { im.style.transformOrigin = k % 2 ? '60% 45%' : '42% 55%'; im.animate({ transform: ['scale(1)', 'scale(1.06)'] }, { duration: hold() + 1600, easing: 'ease-out', fill: 'forwards' }); });
  };
  const setPlaying = on => {
    playing = on;
    playBtn.replaceChildren(icon(on ? 'pause' : 'play'));
    playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
    clearTimeout(timer);
    cancelAnimationFrame(scroller);
    if (on) { queue(); wake(); } else showBar(true);
  };
  const hold = () => slides[i].brief ? 2600 : Math.min(24000, 5000 + slides[i].long * 42);
  const queue = () => {
    clearTimeout(timer);
    cancelAnimationFrame(scroller);
    const box = leaf.querySelector('.leaf-in'), extra = box.scrollHeight - box.clientHeight, wait = hold() + (extra > 8 ? extra * 14 : 0);
    if (extra > 8) { // a page taller than the screen drifts gently upwards
      const t0 = performance.now() + 2200;
      const drift = t => { box.scrollTop = Math.max(0, Math.min(1, (t - t0) / (wait - 4200))) * extra; if (playing) scroller = requestAnimationFrame(drift); };
      scroller = requestAnimationFrame(drift);
    }
    timer = setTimeout(() => i < slides.length - 1 ? go(1) : setPlaying(false), wait);
  };
  const tidyCount = () => { count.textContent = `${i + 1} of ${slides.length}`; line.style.transform = `scaleX(${(i + 1) / slides.length})`; };

  async function go(d) {
    const n = i + d;
    if (busy || n < 0 || n >= slides.length) return;
    busy = true;
    clearTimeout(timer);
    cancelAnimationFrame(scroller);
    const old = leaf, next = build(n), opening = slides[i].cover && d > 0 && !plain();
    leaf = next; i = n; tidyCount();
    if (d > 0) old.before(next); else old.after(next);
    // Let the new page's photos arrive before the old one lifts away.
    await Promise.race([Promise.all([...next.querySelectorAll('img')].map(im => im.src ? im.decode().catch(() => {}) : new Promise(r => im.addEventListener('load', r, { once: true })))), new Promise(r => setTimeout(r, 700))]);
    breathe();
    const turning = d > 0 ? old : next, dir = d > 0 ? 'normal' : 'reverse';
    if (opening) { const show = openShow(dlg, old.querySelector('.cover')); old.style.visibility = 'hidden'; await show; }
    else if (calm) await (d > 0 ? old : next).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 500, direction: dir, fill: 'both' }).finished.catch(() => {});
    else {
      const o = { duration: 1250, easing: 'cubic-bezier(.45,.05,.35,1)', direction: dir, fill: 'both' };
      turning.querySelector('.shade').animate([{ opacity: 0 }, { opacity: .5 }], o);
      await turning.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-96deg)' }], o).finished.catch(() => {});
    }
    old.remove();
    [next, next.querySelector('.shade')].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    busy = false;
    if (dlg.open && playing) queue();
  }

  const showBar = stay => {
    dlg.classList.add('bar-on');
    clearTimeout(hideTimer);
    if (!stay) hideTimer = setTimeout(() => playing && dlg.classList.remove('bar-on'), 3200);
  };
  const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may dim, that's all */ } };
  const back = () => { if (document.visibilityState === 'visible') { if (playing) wake(); } else setPlaying(false); };

  stage.addEventListener('click', () => dlg.classList.contains('bar-on') && playing ? dlg.classList.remove('bar-on') : showBar(!playing));
  swipe(stage, go);
  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); setPlaying(!playing); }
  });
  document.addEventListener('visibilitychange', back);
  dlg.addEventListener('close', () => {
    clearTimeout(timer); clearTimeout(hideTimer); cancelAnimationFrame(scroller);
    playing = false;
    document.removeEventListener('visibilitychange', back);
    lock?.release?.().catch(() => {});
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    dlg.remove();
  });

  leaf = build(i);
  stage.append(leaf);
  breathe();
  tidyCount();
  document.body.append(dlg);
  dlg.showModal();
  dlg.tabIndex = -1;
  dlg.focus();
  if (matchMedia('(pointer: fine)').matches) dlg.requestFullscreen?.().catch(() => {});
  setPlaying(true);
  showBar();
}
