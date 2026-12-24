// The short scenes: the opening shot, the cover swinging open, the gift, a
// sealed letter, and pages that turn under a finger. Everything in them is
// drawn on the phone from the book itself. A tap finishes any scene at once,
// and More has a switch that turns them off.

import { S } from './store.js';
import { h, still } from './util.js';
import { coverEl } from './render.js';
import { frame } from './photos.js';

export const calm = () => still() || S.set?.scenes === false;

const OUT = 'cubic-bezier(.16,.84,.3,1)', INOUT = 'cubic-bezier(.55,.04,.2,1)', IN = 'cubic-bezier(.5,0,.9,.5)';

// Runs animations and waits together. A tap, a key or leaving the app ends them
// all at once, so a scene can never hold anyone up.
function reel() {
  const going = new Set(), all = [], waits = new Set();
  let rushed = false;
  const rush = () => { rushed = true; [...going].forEach(a => a.finish()); [...waits].forEach(w => w()); };
  const hidden = () => document.hidden && rush();
  const on = (f) => { f('pointerdown', rush, true); f('keydown', rush, true); f('visibilitychange', hidden); };
  on(document.addEventListener.bind(document));
  return {
    rush, get rushed() { return rushed; },
    play(el, frames, o) {
      if (!el) return Promise.resolve();
      const a = el.animate(frames, { duration: 600, easing: OUT, fill: 'both', ...o });
      going.add(a); all.push(a);
      if (rushed) a.finish();
      return a.finished.catch(() => {}).then(() => { going.delete(a); });
    },
    wait: ms => rushed ? Promise.resolve() : new Promise(ok => {
      const done = () => { clearTimeout(t); waits.delete(done); ok(); }, t = setTimeout(done, ms);
      waits.add(done);
    }),
    end() { on(document.removeEventListener.bind(document)); all.forEach(a => a.cancel()); },
  };
}

const at = (x, y, z, rx, ry, rz, s) => `translate3d(${x},${y},${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale3d(${s},${s},${s})`;

// ---------- the book as a real object, with boards, pages and a cover that opens

function book3(cover, { page, leaves = [] } = {}) {
  return h('div.b3', null, h('div.b3-shadow'), h('div.b3-back'), h('div.b3-edge.r'), h('div.b3-edge.b'), h('div.b3-spine'),
    h('div.b3-page', null, page, h('div.shade')), leaves,
    h('div.b3-lid', null, h('div.b3-lining'), h('div.b3-front', null, cover)));
}

const lit = (r, cover, delay, duration) => {
  r.play(cover.querySelector('.sheen'), { transform: ['translateX(-70%)', 'translateX(70%)'], opacity: [0, 1, 1, 0] }, { delay, duration, easing: 'ease-in-out' });
  cover.querySelectorAll('.plate strong, .emblem, .foil-frame').forEach(el => r.play(el, { backgroundPosition: ['104% 50%', '30% 50%'] }, { delay, duration, easing: 'ease-in-out' }));
};

const stage = (...inside) => {
  const el = h('div.scene', { 'aria-hidden': 'true' }, inside);
  document.body.append(el);
  document.body.classList.add('in-scene');
  return el;
};
const clear = (scene, r) => { scene.remove(); document.body.classList.remove('in-scene'); r.end(); };

// ---------- opening the app: close on the linen, then back until the book lies on the desk

export async function launch(grand) {
  const home = document.querySelector('.home'), real = home?.querySelector('.cover-btn .cover');
  if (!real || document.hidden || calm()) return;
  const r = reel(), tabs = document.querySelector('#tabs');
  const rise = (delay, gap) => {
    [...home.children].slice(1).forEach((el, i) => r.play(el, { opacity: [0, 1], transform: ['translateY(28px)', 'none'] }, { duration: 760, delay: delay + Math.min(i, 5) * gap }));
    return r.play(tabs, { opacity: [0, 1], transform: ['translateY(36px)', 'none'] }, { duration: 760, delay });
  };
  if (!grand) {
    lit(r, real, 260, 1100);
    rise(110, 50);
    await r.play(real, { opacity: [0, 1], transform: ['translateY(20px) scale(.95)', 'none'] }, { duration: 760 });
    await r.wait(900);
    r.end();
    return;
  }
  const box = real.getBoundingClientRect(), K = 1.8, w = box.width * K;
  const cover = coverEl({ hint: true }), b = book3(cover), bg = h('div.scene-bg'), veil = h('div.scene-veil');
  for (const [k, v] of [['--bw', w + 'px'], ['left', box.left + box.width / 2 - w / 2 + 'px'], ['top', box.top + box.height / 2 - w * .625 + 'px']]) b.style.setProperty(k, v);
  const scene = stage(bg, b, veil);
  r.play(veil, { opacity: [1, 0] }, { duration: 700, easing: 'ease-out' });
  lit(r, cover, 250, 1700);
  r.play(bg, { opacity: [1, 0] }, { delay: 1900, duration: 600, easing: 'ease-in-out' });
  rise(1850, 70);
  await r.play(b, [
    { transform: at('3vw', '13vh', 330, 57, 0, -24, 1), easing: 'cubic-bezier(.35,.1,.65,.9)' },
    { transform: at('-1vw', '10vh', 270, 50, 0, -16, 1), offset: .44, easing: 'cubic-bezier(.62,.02,.16,1)' },
    { transform: at('0vw', '0vh', 0, 0, 0, 0, 1 / K) },
  ], { duration: 2500, easing: 'linear' });
  await r.play(b, { opacity: [1, 0] }, { duration: 220, easing: 'linear' });
  clear(scene, r);
}

// ---------- the cover swings open and the page inside comes up to meet the reader

async function swing(r, scene, { from, tilt = [0, 0], to, page, photos = [], title = true }) {
  const w = to.width / .98, x = to.left, y = to.top - w * .015, s = from.width / w;
  const dx = from.left + from.width / 2 - (x + w / 2), dy = from.top + from.width * .625 - (y + w * .625);
  const leaf = inside => h('div.b3-leaf', null, h('div.aft'), h('div.fore', null, inside));
  const name = S.book.title.trim(), line = S.book.line.trim();
  const leaves = [
    title && leaf(h('p.half-title', null, name || 'Dear Days', line && h('small', null, line))),
    ...photos.map(ph => leaf(h('div.print', null, frame(ph, { shape: 1, kind: 'thumb' })))),
  ].filter(Boolean);
  const cover = coverEl({ hint: true }), b = book3(cover, { page, leaves }), n = leaves.length;
  for (const [k, v] of [['--bw', w + 'px'], ['left', x + 'px'], ['top', y + 'px']]) b.style.setProperty(k, v);
  scene.append(b);
  const total = 1450 + n * 130;
  leaves.forEach((el, i) => {
    const z = -1 - i * .5;
    r.play(el, { transform: [`translateZ(${z}px) rotateY(0deg)`, `translateZ(${z}px) rotateY(-174deg)`] }, { delay: 330 + i * 140, duration: 950, easing: INOUT });
  });
  b.querySelector('.b3-page').style.transform = `translateZ(${-2 - n * .5}px)`;
  r.play(b.querySelector('.b3-page .shade'), { opacity: [.7, 0] }, { delay: 300, duration: total - 500, easing: 'ease-out' });
  r.play(b.querySelector('.b3-lid'), { transform: ['rotateY(0deg)', 'rotateY(-176deg)'] }, { delay: 60, duration: 1150, easing: INOUT });
  await r.play(b, [
    { transform: at(dx + 'px', dy + 'px', 0, tilt[0], tilt[1], 0, s), easing: 'cubic-bezier(.5,.02,.6,.9)' },
    { transform: at(dx * .5 + w * .05 + 'px', dy * .62 + 'px', 0, 15, -4, 0, s + (1 - s) * .3), offset: .45, easing: 'cubic-bezier(.3,.2,.2,1)' },
    { transform: at('0px', '0px', 0, 0, 0, 0, 1) },
  ], { duration: total, easing: 'linear' });
}

// Goes to a page underneath, while the scene plays on top of it.
export async function openBook({ go, hash, from, tilt, photos, page }) {
  if (calm()) return go(hash);
  const main = document.querySelector('#main'), old = main.firstElementChild, was = old.getBoundingClientRect();
  const swapped = new Promise(ok => {
    const seen = new MutationObserver(() => { seen.disconnect(); ok(); });
    seen.observe(main, { childList: true });
    setTimeout(ok, 1500);
  });
  document.body.classList.add('in-scene');
  go(hash);
  await swapped;
  const paper = main.querySelector('.reader .page');
  if (!paper) return document.body.classList.remove('in-scene');
  const r = reel(), past = h('div.scene-past', { inert: true }, old);
  for (const [k, v] of [['left', was.left], ['top', was.top], ['width', was.width]]) past.style[k] = v + 'px';
  old.querySelectorAll('.cover-btn, .b3, .gift-foot').forEach(el => { el.style.visibility = 'hidden'; });
  const scene = stage(h('div.scene-bg'), past);
  r.play(past, { opacity: [1, 0], transform: ['none', 'translateY(18px)'] }, { duration: 320, easing: 'ease-out' });
  await swing(r, scene, { from, tilt, photos, page, to: paper.getBoundingClientRect() });
  await r.play(scene, { opacity: [1, 0] }, { duration: 240, easing: 'linear' });
  clear(scene, r);
}

// The same opening, inside the slideshow.
export async function openShow(host, cover) {
  const r = reel(), box = cover.getBoundingClientRect(), W = innerWidth, H = innerHeight, w = Math.max(W, H / 1.22) * 1.02;
  const scene = h('div.scene', { 'aria-hidden': 'true' }, h('div.scene-bg'));
  host.append(scene);
  await swing(r, scene, { from: box, to: { left: 0, top: (H - w * 1.25) / 2, width: w }, title: false });
  await r.play(scene, { opacity: [1, 0] }, { duration: 380, easing: 'linear' });
  scene.remove();
  r.end();
}

// ---------- the gift

function svg(name, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
function bow() {
  const satin = (d, shade = 'url(#satin)') => [svg('path', { d, class: 'silk' }), svg('path', { d, fill: shade })];
  const flip = kids => svg('g', { transform: 'matrix(-1 0 0 1 200 0)' }, ...kids);
  const loop = () => [
    ...satin('M100 60C84 34 46 2 22 12C2 21 2 52 20 66C42 82 80 72 100 64Z'),
    ...satin('M94 60C78 44 50 26 35 31C24 36 25 50 37 57C54 65 80 63 94 61Z', 'url(#hollow)'),
    svg('path', { d: 'M97 57C82 36 50 11 28 17', fill: 'none', stroke: 'rgba(255,255,255,.35)', 'stroke-width': 1.6, 'stroke-linecap': 'round' }),
  ];
  const tail = () => satin('M97 62C90 82 70 98 42 122L58 121L64 134C84 112 102 92 107 66Z', 'url(#fall)');
  const stops = list => list.map(([o, c]) => svg('stop', { offset: o, 'stop-color': c.startsWith('w') ? '#fff' : '#000', 'stop-opacity': c.slice(1) }));
  return svg('svg', { viewBox: '0 0 200 136', class: 'bow', 'aria-hidden': 'true' },
    svg('defs', {},
      svg('linearGradient', { id: 'satin', x1: 0, y1: 0, x2: .35, y2: 1 }, ...stops([[0, 'w.42'], [.35, 'w.04'], [.7, 'b.14'], [1, 'b.34']])),
      svg('linearGradient', { id: 'hollow', x1: 0, y1: 0, x2: 1, y2: .3 }, ...stops([[0, 'b.28'], [1, 'b.58']])),
      svg('linearGradient', { id: 'fall', x1: 1, y1: 0, x2: 0, y2: 1 }, ...stops([[0, 'b.42'], [.3, 'w.16'], [.62, 'b.06'], [1, 'w.12']])),
      svg('radialGradient', { id: 'knot', cx: .36, cy: .26, r: .9 }, ...stops([[0, 'w.5'], [.5, 'b0'], [1, 'b.42']]))),
    svg('g', { class: 'tail' }, ...tail()), svg('g', { class: 'tail' }, flip(tail())),
    svg('g', { class: 'loop a' }, ...loop()), svg('g', { class: 'loop z' }, flip(loop())),
    svg('g', { class: 'knot' }, ...satin('M88 50C94 45 106 45 112 50C116 57 116 68 112 75C106 79 94 79 88 75C84 68 84 57 88 50Z', 'url(#knot)')));
}

// Gold flecks that lift off as the paper opens.
function flecks(canvas, r) {
  const k = Math.min(2, devicePixelRatio || 1), W = canvas.width = canvas.clientWidth * k, H = canvas.height = canvas.clientHeight * k, g = canvas.getContext('2d');
  const style = getComputedStyle(document.documentElement), gold = ['--f1', '--f2', '--f3', '--f2'].map(v => style.getPropertyValue(v).trim());
  const bits = Array.from({ length: 84 }, (_, i) => {
    const a = Math.random() * 6.28, v = (.25 + Math.random()) * W * .0125, far = Math.sqrt(Math.random()) * W * .24;
    return { x: W / 2 + Math.cos(a) * far, y: H * .42 + Math.sin(a) * far * 1.2, dx: Math.cos(a) * v, dy: Math.sin(a) * v * .8 - W * .006, spin: Math.random() * 6, turn: .08 + Math.random() * .16, size: (1.4 + Math.random() * 3.2) * k, color: gold[i % 4], life: .75 + Math.random() * .25 };
  });
  const t0 = performance.now(), LAST = 2600;
  const draw = now => {
    const t = (now - t0) / LAST;
    g.clearRect(0, 0, W, H);
    if (t >= 1 || r.rushed || !canvas.isConnected) return;
    for (const b of bits) {
      b.dx *= .965; b.dy = b.dy * .965 + W * .00016; b.x += b.dx; b.y += b.dy; b.spin += b.turn;
      g.globalAlpha = Math.max(0, Math.min(1, (b.life - t) * 3));
      g.fillStyle = b.color;
      g.save(); g.translate(b.x, b.y); g.rotate(b.spin * .6); g.scale(1, Math.cos(b.spin)); g.fillRect(-b.size / 2, -b.size, b.size, b.size * 2); g.restore();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

const RESTING = [20, -23], SHOWN = [9, -15];

export function giftView({ sign, onopen }) {
  const quiet = calm(), cover = coverEl();
  const half = side => h('div.wrap-half.' + side, null, h('div.wrap-out'), h('div.wrap-in'));
  const left = half('l'), right = half('r'), tie = bow();
  const bands = ['v.a', 'v.z', 'h.a', 'h.z', 'side'].map(c => h('div.band.' + c));
  const tag = h('div.tag', null, 'For you', sign && h('small', null, 'From ' + sign));
  const b = book3(cover), glow = h('div.bloom'), gold = h('canvas.flecks');
  if (!quiet) { b.classList.add('wrapped'); b.append(left, right, ...bands, tie, tag); }
  const begin = h('button.btn.primary', { onclick: () => unwrap() }, 'Unwrap it'), open = h('button.btn.primary', { onclick: () => finish() }, 'Open the book');
  begin.hidden = quiet; open.hidden = !quiet;
  const root = h('section.reveal', null, h('div.gift-stage', null, glow, b, gold), h('div.gift-foot', null, begin, open));
  const pose = ([x, y], s, up = 0, z = 0) => at('0px', up + 'px', 0, x, y, z, s);
  b.style.transform = quiet ? 'none' : pose(RESTING, 1, 0, 4);
  let idle, busy = false;

  if (!quiet) queueMicrotask(async () => {
    const drop = b.animate([{ transform: pose([46, -30], .82, -innerHeight * .55, 14), easing: 'cubic-bezier(.3,.6,.3,1)' }, { transform: pose(RESTING, 1.02, 7, 3), offset: .7, easing: 'ease-in-out' }, { transform: pose(RESTING, 1, 0, 4) }], { duration: 1250 });
    begin.animate({ opacity: [0, 0, 1] }, { duration: 1500 });
    await drop.finished.catch(() => {});
    if (!busy) idle = b.animate({ transform: [pose(RESTING, 1, 0, 4), pose([17, -17], 1.015, -9, 2)] }, { duration: 2400, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });
  });
  b.addEventListener('click', () => { if (!open.hidden) finish(); else unwrap(); });

  async function unwrap() {
    if (busy || quiet) return;
    busy = true;
    const now = getComputedStyle(b).transform;
    idle?.cancel();
    const r = reel(), p = r.play;
    p(begin, { opacity: [1, 0], transform: ['none', 'scale(.94)'] }, { duration: 260 });
    // The bow comes undone, the tag drops, the ribbon slides off.
    p(tie.querySelector('.loop.a'), { transform: ['none', 'rotate(24deg) scale(.12)'], opacity: [1, 1, 0] }, { duration: 460, easing: IN });
    p(tie.querySelector('.loop.z'), { transform: ['none', 'rotate(-24deg) scale(.12)'], opacity: [1, 1, 0] }, { duration: 460, delay: 70, easing: IN });
    tie.querySelectorAll('.tail').forEach((t, i) => p(t, { transform: ['none', `translate(${i ? 60 : -60}px, 70px) rotate(${i ? -20 : 20}deg)`], opacity: [1, 1, 0] }, { duration: 620, delay: 330, easing: IN }));
    p(tie.querySelector('.knot'), { transform: ['none', 'scale(1.25)', 'scale(.1)'], opacity: [1, 1, 0] }, { duration: 420, delay: 380 });
    p(tag, { transform: ['translateZ(9px) rotate(9deg)', 'translateZ(9px) translateY(70vh) rotate(58deg)'], opacity: [1, 1, 0] }, { duration: 760, delay: 160, easing: IN });
    [['0,-150%'], ['0,150%'], ['-170%,0'], ['170%,0']].forEach(([to], i) => p(bands[i], { transform: ['translateZ(3px)', `translateZ(26px) translate(${to})`], opacity: [1, 1, 0] }, { duration: 620, delay: 560 + i * 45, easing: IN }));
    p(bands[4], { opacity: [1, 0] }, { duration: 200, delay: 560 });
    // The paper opens like two doors, then falls away.
    p(right, { transform: ['translateZ(2.4px) rotateY(0deg)', 'translateZ(2.4px) rotateY(160deg)'] }, { duration: 980, delay: 960, easing: INOUT });
    p(left, { transform: ['translateZ(1.4px) rotateY(0deg)', 'translateZ(1.4px) rotateY(-160deg)'] }, { duration: 980, delay: 1090, easing: INOUT });
    root.querySelectorAll('.wrap-half > *').forEach(el => p(el, { opacity: [1, 0] }, { duration: 420, delay: 1800, easing: 'ease-in' }));
    p(glow, { opacity: [0, 1, 0], transform: ['scale(.4)', 'scale(1)', 'scale(1.25)'] }, { duration: 2300, delay: 960, easing: 'ease-out' });
    p(b, { transform: [now, pose(RESTING, 1, 0, 4), pose(SHOWN, 1.09)] }, { duration: 2300, delay: 200, easing: INOUT });
    lit(r, cover, 1750, 1500);
    await r.wait(1080);
    b.classList.remove('wrapped');
    if (!r.rushed) flecks(gold, r);
    await r.wait(1150);
    open.hidden = false;
    p(open, { opacity: [0, 1], transform: ['translateY(14px)', 'none'] }, { duration: 520 });
    await r.wait(1150);
    b.style.transform = pose(SHOWN, 1.09);
    [left, right, tie, tag, ...bands, begin].forEach(el => el.remove());
    r.end();
  }

  function finish() {
    if (root.dataset.done) return;
    root.dataset.done = 1;
    const box = root.querySelector('.gift-stage').getBoundingClientRect(), w = b.offsetWidth;
    onopen({ from: { left: box.left + b.offsetLeft - w * .045, top: box.top + b.offsetTop - w * .05625, width: w * 1.09 }, tilt: SHOWN });
  }
  return root;
}

// ---------- a sealed note: the wax cracks, the flap lifts, the letter comes out

export async function letterScene(n, env) {
  if (calm()) return;
  const big = h('div.env-big', null, h('div.inside'), h('div.sheet-out'), h('div.pocket'), h('div.folds'), h('div.flap-shade'),
    h('div.flap3', null, h('div.out'), h('div.in')), h('span.wax', null, h('i'), h('i')));
  const bits = n.text.split(/(\s+)/), step = Math.min(42, 1700 / bits.length);
  const text = h('p', null, bits.map((w, i) => w.trim() ? h('span.w', { style: { 'animation-delay': 420 + i * step + 'ms' } }, w) : w));
  const paper = h('div.letter-paper', { hidden: true, tabindex: '0' }, text, n.from.trim() && h('span.from.w', { style: { 'animation-delay': 560 + bits.length * step + 'ms' } }, '— ' + n.from));
  const keep = h('button.btn.primary', { hidden: true, onclick: () => close() }, 'Keep it on the page');
  const dlg = h('dialog.letter-scene', { 'aria-label': 'A note for you' }, big, paper, h('div.letter-foot', null, keep));
  const from = env.getBoundingClientRect();
  document.body.append(dlg);
  dlg.showModal();
  const r = reel(), p = r.play, get = c => big.querySelector(c);
  let close;
  const closed = new Promise(ok => { close = async () => { await dlg.animate({ opacity: [1, 0] }, { duration: 220, fill: 'both' }).finished.catch(() => {}); dlg.close(); ok(); }; });
  dlg.addEventListener('cancel', e => { e.preventDefault(); keep.hidden ? r.rush() : close(); });
  dlg.addEventListener('click', e => { if (e.target === dlg && !keep.hidden && !dlg.dataset.fresh) close(); });
  env.style.visibility = 'hidden';

  const mid = 'translate(-50%,-50%)', to = big.offsetWidth;
  await p(big, { transform: [`translate(-50%,-50%) translate(${from.left + from.width / 2 - innerWidth / 2}px, ${from.top + from.height / 2 - innerHeight / 2}px) scale(${from.width / to})`, mid] }, { duration: 780 });
  await p(get('.wax'), { transform: ['none', 'scale(1.1) rotate(-4deg)', 'scale(1.06) rotate(5deg)', 'scale(1.08)'] }, { duration: 340, easing: 'ease-in-out' });
  const [a, z] = get('.wax').children;
  p(a, { transform: ['none', 'translate(-12%,2%) rotate(-8deg)', 'translate(-80%,150%) rotate(-70deg)'], opacity: [1, 1, 0] }, { duration: 700, easing: IN });
  p(z, { transform: ['none', 'translate(12%,4%) rotate(9deg)', 'translate(90%,170%) rotate(80deg)'], opacity: [1, 1, 0] }, { duration: 700, easing: IN });
  await r.wait(330);
  const lift = p(get('.flap3'), { transform: ['rotateX(0deg)', 'rotateX(180deg)'] }, { duration: 760, easing: INOUT });
  p(get('.flap-shade'), { opacity: [1, 0] }, { duration: 300 });
  await r.wait(400);
  big.classList.add('opened');
  await lift;
  p(big, { transform: [mid, 'translate(-50%,-50%) translateY(15vh)'] }, { duration: 700, easing: INOUT });
  await p(get('.sheet-out'), { transform: ['none', 'translateY(-86%)'] }, { duration: 700, easing: INOUT });
  paper.hidden = false;
  if (r.rushed) paper.classList.add('now');
  dlg.dataset.fresh = 1;
  p(big, { transform: ['translate(-50%,-50%) translateY(15vh)', 'translate(-50%,-50%) translateY(75vh)'], opacity: [1, 0] }, { duration: 620, easing: IN });
  await p(paper, { transform: ['translateY(-3vh) scale(.84,.42)', 'none'], opacity: [0, 1, 1] }, { duration: 760 });
  big.hidden = true;
  if (!r.rushed) await r.wait(Math.min(900, bits.length * step));
  if (r.rushed) paper.classList.add('now');
  keep.hidden = false;
  keep.animate({ opacity: [0, 1], transform: ['translateY(12px)', 'none'] }, { duration: 420, easing: OUT });
  r.end();
  // From here a tap on the page shows any words still on their way.
  dlg.addEventListener('pointerdown', () => { paper.classList.add('now'); setTimeout(() => delete dlg.dataset.fresh, 400); }, { once: true });
  setTimeout(() => delete dlg.dataset.fresh, 2200);
  keep.focus({ preventScroll: true });
  await closed;
  dlg.remove();
}

// ---------- a photo that travels from a list to its page and back

export function lift(a, growing) {
  const spot = el => { const r = el.getBoundingClientRect(); return { w: el.offsetWidth, h: el.offsetHeight, x: r.left + r.width / 2, y: r.top + r.height / 2, seen: r.bottom > 30 && r.top < innerHeight - 30 }; };
  const from = spot(a), copy = growing ? null : a.cloneNode(true);
  if (!from.seen || !from.w) return null;
  return b => {
    const to = b && spot(b);
    if (!to?.seen || !to.w) return;
    const big = growing ? to : from, small = growing ? from : to, pic = copy || b.cloneNode(true);
    const m = Math.min(big.w, big.h), side = (big.w - m) / 2, over = big.h - m, k = small.w / m;
    const fly = h('div.fly', { 'aria-hidden': 'true' }, pic);
    for (const [p, v] of [['left', big.x - big.w / 2], ['top', big.y - big.h / 2], ['width', big.w]]) fly.style[p] = v + 'px';
    fly.style.transformOrigin = `50% ${over * .35 + m / 2}px`;
    const far = { transform: `translate(${small.x - big.x}px, ${small.y - (big.y - big.h / 2 + over * .35 + m / 2)}px) scale(${k})`, clipPath: `inset(${over * .35}px ${side}px ${over * .65}px ${side}px)` };
    const near = { transform: 'none', clipPath: 'inset(0px 0px 0px 0px)' };
    b.style.visibility = 'hidden';
    document.body.append(fly);
    const run = fly.animate(growing ? [far, near] : [near, far], { duration: 460, easing: 'cubic-bezier(.3,.7,.15,1)', fill: 'both' });
    const done = () => { b.style.visibility = ''; fly.remove(); };
    run.finished.then(done, done);
    setTimeout(done, 900);
  };
}

// ---------- turning a page. The new page is already in place; the old one lifts
// off it (or the earlier one comes back down over it).

const AWAY = -98, hinge = a => `rotateY(${a}deg)`;

export function playTurn(box, paper, { d, old, y = 0, angle }) {
  const moving = d > 0 ? old : paper, under = d > 0 ? paper : old, a0 = angle ?? (d > 0 ? 0 : AWAY), a1 = d > 0 ? AWAY : 0;
  old.style.top = -y + 'px';
  old.inert = true;
  old.setAttribute('aria-hidden', 'true');
  old.classList.remove('lifting');
  old.classList.add(d > 0 ? 'turning' : 'beneath');
  old.style.transform = '';
  d > 0 ? box.append(old) : box.prepend(old);
  if (d < 0) paper.classList.add('lifting');
  old.querySelectorAll(':scope > .shade').forEach(x => x.remove());
  const shade = h('div.shade'), cast = h('div.cast'), part = Math.abs(a1 - a0) / -AWAY;
  moving.append(shade); under.append(cast);
  const o = { duration: 260 + 480 * part, easing: angle === undefined ? 'cubic-bezier(.45,.05,.3,1)' : 'cubic-bezier(.2,.5,.3,1)', fill: 'both' };
  const deep = a => Math.abs(a / AWAY);
  shade.animate({ opacity: [deep(a0) * .6, deep(a1) * .6] }, o);
  cast.animate({ opacity: [1 - deep(a0), 1 - deep(a1)] }, o);
  const run = moving.animate({ transform: [hinge(a0), hinge(a1)] }, o);
  let over = false;
  const done = () => { if (over) return; over = true; old.remove(); shade.remove(); cast.remove(); run.cancel(); paper.classList.remove('lifting'); };
  run.finished.then(done, done);
  setTimeout(done, 1400);
}

// Lets a finger carry the page. `near(d)` gives the paper that comes next, and
// `turn(d, angle)` finishes the job once she lets go.
export function dragTurn(root, paper, near, turn) {
  let t = null;
  const box = paper.parentElement;
  const back = () => {
    if (!t?.on) { t = null; return; }
    const { el, next, d, shade, cast } = t, from = t.angle;
    t = null;
    const run = el.animate({ transform: [hinge(from), hinge(d > 0 || !next ? 0 : AWAY)] }, { duration: 320, easing: OUT });
    const done = () => { shade.remove(); cast.remove(); el.classList.remove('lifting', 'turning'); el.style.transform = ''; if (next) { next.remove(); next.classList.remove('beneath', 'turning'); next.style.top = ''; } };
    run.finished.then(done, done);
  };
  root.addEventListener('touchstart', e => {
    const f = e.touches[0];
    if (e.touches.length > 1) return back();
    // The very left edge belongs to the phone's own "back" swipe.
    if (f.clientX < 26 || e.target.closest('.dock') || box.querySelector('.turning, .beneath, .lifting')) return;
    t = { x: f.clientX, y: f.clientY, px: f.clientX, pt: e.timeStamp, v: 0 };
  }, { passive: true });
  root.addEventListener('touchmove', e => {
    if (!t || e.touches.length > 1) return;
    const f = e.touches[0], dx = f.clientX - t.x, dy = f.clientY - t.y;
    if (!t.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { t = null; return; }
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
      if (e.cancelable) e.preventDefault(); // claim the finger on its first sideways move, before the phone does
      t.d = dx < 0 ? 1 : -1; t.x = f.clientX; t.on = true; t.w = box.clientWidth;
      t.next = still() ? null : near(t.d);
      t.el = t.d < 0 && t.next ? t.next : paper;
      t.shade = h('div.shade'); t.cast = h('div.cast');
      if (t.next) {
        t.next.style.top = scrollY + 'px';
        t.next.classList.add(t.d > 0 ? 'beneath' : 'turning');
        t.d > 0 ? box.prepend(t.next) : box.append(t.next);
        (t.d > 0 ? t.next : paper).append(t.cast);
      }
      t.el.append(t.shade);
      if (t.el === paper) paper.classList.add('lifting');
      return;
    }
    if (e.cancelable) e.preventDefault();
    const gone = Math.max(0, Math.min(1, -dx * t.d / (t.w * .92)));
    // The free edge of the paper stays under the finger.
    t.q = gone;
    t.angle = !t.next ? -7 * (1 - Math.exp(-gone * 4)) : t.d > 0 ? -Math.acos(1 - gone) / Math.PI * 180 : -Math.acos(gone) / Math.PI * 180;
    t.el.style.transform = hinge(t.angle);
    t.shade.style.opacity = Math.abs(t.angle / AWAY) * .6;
    t.cast.style.opacity = 1 - Math.abs(t.angle / AWAY);
    const dt = e.timeStamp - t.pt;
    if (dt > 0) { t.v = t.v * .4 + (f.clientX - t.px) / dt * .6; t.px = f.clientX; t.pt = e.timeStamp; }
  }, { passive: false });
  root.addEventListener('touchend', e => {
    if (!t?.on) { t = null; return; }
    const { d, next, q = 0, v } = t;
    if (!next && !still()) return back();
    if (q > .38 || (q > .02 && -v * d > .35) || (still() && q > .15)) {
      const angle = t.angle;
      t.shade?.remove(); t.cast?.remove();
      t = null;
      if (!turn(d, angle)) { paper.classList.remove('lifting'); paper.style.transform = ''; }
    } else back();
  }, { passive: true });
  root.addEventListener('touchcancel', back, { passive: true });
}
