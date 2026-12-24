// Draws the cover and the pages, for reading and for the slideshow.

import { S, isBlank, isSealed, isShort, isWaiting, putPage, monthName } from './store.js';
import { frame, visible, rowsOf, photoURL } from './photos.js';
import { h, icon, sheet, showDay, ask, toast } from './util.js';
import { letterScene } from './scenes.js';

// ---------- linen, paper, foil and gift wrap, drawn here so nothing is downloaded

export const SUNRISE = 'M22 62a28 28 0 0 1 56 0M50 14v10M23.5 25.5l6.5 7.5M76.5 25.5l-6.5 7.5M8 50l10 3M92 50l-10 3M4 70c16-10 30-9 46 0s30 10 46 0M14 84c13-7 24-6 36 0s23 7 36 0';

// Smooth random noise that repeats without a seam.
const noise = (n, cells) => {
  const v = Float32Array.from({ length: cells * cells }, Math.random), k = new Uint16Array(n), k1 = new Uint16Array(n), f = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / n * cells, c = t | 0, r = t - c; k[i] = c; k1[i] = (c + 1) % cells; f[i] = r * r * (3 - 2 * r); }
  return (x, y) => {
    const a = k[y] * cells, b = k1[y] * cells, l = k[x], r = k1[x], fx = f[x], top = v[a + l] + (v[a + r] - v[a + l]) * fx;
    return top + (v[b + l] + (v[b + r] - v[b + l]) * fx - top) * f[y];
  };
};
// Each pixel is one number: above zero is light, below is shadow.
const pixels = (g, n, light, dark, fn) => {
  const d = g.createImageData(n, n), px = new Uint32Array(d.data.buffer);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const a = fn(x, y); px[i] = a > 0 ? (a > 80 ? 80 : a) << 24 | light : (a < -120 ? 120 : -a) << 24 | dark; }
  g.putImageData(d, 0, 0);
};

// Woven cloth, thread by thread. It repeats without a seam.
export function linen(g, n) {
  const p = 5, k = n / p, thread = () => { const t = Array.from({ length: k }, () => (Math.random() - .5) * .34); return t.map((v, i) => v + (Math.random() > .93 ? .2 : 0) + t[(i + 1) % k] * .3); };
  const warp = thread(), weft = thread(), slub = noise(n, Math.round(n / 17)), wide = noise(n, Math.round(n / 48));
  const bump = Array.from({ length: p * p }, (_, q) => { // one crossing of two threads
    const across = (q % p + .5) / p - .5, along = (Math.floor(q / p) + .5) / p - .5;
    return Math.cos(across * Math.PI) * (.62 + .38 * Math.cos(along * Math.PI)) - .56 - across * .5;
  });
  pixels(g, n, 0xecfaff, 0, (x, y) => {
    const i = x / p | 0, j = y / p | 0, up = (i + j) % 2 === 0;
    const v = (up ? bump[(y % p) * p + x % p] + warp[i] : bump[(x % p) * p + y % p] + weft[j]) + (slub(x, y) - .5) * .2 + (wide(x, y) - .5) * .1;
    return v > 0 ? v * 92 : v * 150;
  });
}

export async function textures() {
  const keep = (name, blob) => document.documentElement.style.setProperty(name, `url("${URL.createObjectURL(blob)}")`);
  const tile = async (name, size, paint) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size);
    keep(name, await new Promise(r => c.toBlob(r)));
  };
  const grain = tile('--grain', 200, (g, n) => {
    const soft = noise(n, 9), fine = noise(n, 50);
    pixels(g, n, 0x324e5c, 0x324e5c, (x, y) => soft(x, y) * 9 + fine(x, y) * 8 + Math.random() * 7);
    for (let i = 0; i < 26; i++) { // a few loose fibres
      const x = 14 + Math.random() * (n - 28), y = 14 + Math.random() * (n - 28), a = Math.random() * 6.3;
      g.strokeStyle = `rgba(110,92,60,${.05 + Math.random() * .08})`; g.lineWidth = .7;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6 + 3, x + Math.cos(a) * 12, y + Math.sin(a) * 12); g.stroke();
    }
  });
  const weave = tile('--weave', 240, linen);
  // The lining inside the cover and the envelopes: rows of little hills.
  const liner = tile('--liner', 96, (g, n) => {
    g.strokeStyle = 'rgba(255,248,228,.5)'; g.lineWidth = 1.5;
    for (let row = 5; row >= -1; row--) for (let c = -1; c < 3; c++) {
      const x = c * 48 + (row % 2 ? 24 : 0), y = row * 24 + 24;
      g.save(); g.beginPath(); g.arc(x, y, 24, Math.PI, 0); g.lineTo(x + 24, y + 1); g.closePath(); g.clip();
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fillRect(x - 25, y - 25, 50, 50); g.globalCompositeOperation = 'source-over';
      for (const r of [23.2, 17, 11, 5]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
      g.restore();
    }
  });
  const wrap = tile('--wrap', 220, (g, n) => {
    const sun = new Path2D(SUNRISE);
    g.strokeStyle = 'rgba(176,132,56,.85)'; g.lineWidth = 4.6; g.lineCap = 'round';
    for (const [x, y] of [[55, 55], [165, 165]]) { g.save(); g.translate(x - 23, y - 23); g.scale(.46, .46); g.stroke(sun); g.restore(); }
    g.fillStyle = 'rgba(176,132,56,.8)';
    for (const [x, y] of [[165, 55], [55, 165], [0, 0], [n, 0], [0, n], [n, n], [110, 110], [110, 0], [110, n], [0, 110], [n, 110]]) { g.beginPath(); g.arc(x, y, 2.1, 0, 7); g.fill(); }
  });
  keep('--emblem', new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300"><path d="${SUNRISE}" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`], { type: 'image/svg+xml' }));
  await Promise.all([grain, weave, liner, wrap]);
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.book) paintCloth(); });
export function paintCloth() {
  document.documentElement.dataset.color = S.book.color;
  try { localStorage.color = S.book.color; } catch { /* not needed */ }
  requestAnimationFrame(() => {
    // The bar around the clock takes the desk's color, as plain red, green and blue.
    const g = document.createElement('canvas').getContext('2d');
    g.fillStyle = getComputedStyle(document.documentElement).backgroundColor;
    g.fillRect(0, 0, 1, 1);
    const [red, green, blue] = g.getImageData(0, 0, 1, 1).data;
    document.querySelector('meta[name=theme-color]').content = `rgb(${red}, ${green}, ${blue})`;
  });
}

// ---------- cover

// `as` draws a stand-in cover, for the first screens before there is a book.
export function coverEl({ hint = false, as } = {}) {
  const b = as || S.book, title = b.title.trim(), line = b.line.trim(), photo = b.photo;
  const long = title.length > 34 ? 'long' : title.length > 18 ? 'mid' : '';
  return h('div.cover', { class: photo ? 'has-photo' : '' },
    h('div.ribbon'), h('div.board'), h('div.block'),
    h('div.cloth', null,
      photo ? h('div.cover-photo', { style: { '--shape': String(visible(photo).shape) } }, frame(photo)) : [h('div.foil-frame'), h('div.emblem')],
      (title || line || hint) && h('div.plate', null,
        h('strong', { class: long + (title ? '' : ' faint') }, title || (hint ? 'Give your book a title' : '')),
        line && h('span', null, line)),
      h('div.sheen')));
}

// ---------- one page

export function pageEl(page, { mode = 'view', onphoto, onslot } = {}) {
  const { layout, photos } = page;
  const quick = mode === 'small' ? 'thumb' : 'full';
  const tap = ph => mode === 'view' && onphoto ? { onclick: () => onphoto(ph), role: 'button', tabindex: '0', 'aria-label': 'See the whole photo' } : {};
  const fig = (ph, opt = {}) => h('figure', { ...tap(ph), class: opt.cls || '', style: opt.style },
    h('div.print', null, frame(ph, { shape: opt.shape, kind: quick })),
    ph.caption.trim() && h('figcaption', null, ph.caption));
  const rows = (list, target) => rowsOf(list.map(ph => visible(ph).shape), target).map(r =>
    h('div.row', null, r.map(i => fig(list[i], { style: { flex: `${visible(list[i]).shape.toFixed(4)} 1 0` } }))));

  const title = page.title.trim() && h('h2.page-title', null, page.title);
  const date = page.date && h('time.page-date', { datetime: page.date }, showDay(page.date));
  const head = (title || date) && h('header.page-head', null, title, date);
  const words = page.text.trim() && h('p.words' + (isShort(page.text) ? '.short' : ''), null, page.text);
  const slips = page.notes.length > 0 && h('div.slips', null, page.notes.map(n => noteEl(page, n, mode)));

  let body;
  if (layout === 'months') body = [head, monthsEl(page, quick, onslot), words];
  else if (!photos.length) {
    body = isBlank(page) && page.first
      ? [head, h('div.waiting', null, h('span', null, 'This page is waiting for the day.'))]
      : [h('header.page-head', null, date, title), words];
  } else if (layout === 'letter') body = [h('header.page-head', null, date, title), words, h('div.enclosed', null, rows(photos, photos.length === 1 ? 1.2 : 2.6))];
  else if (layout === 'big') {
    body = [h('div.mount', { style: { '--shape': String(visible(photos[0]).shape) } }, fig(photos[0])),
      photos.length > 1 && h('div.mosaic', null, rows(photos.slice(1), 2.8)), head, words];
  } else if (layout === 'strip') {
    const cut = photos.length <= 4 ? 1 : 2, per = Math.ceil(photos.length / cut);
    const strips = Array.from({ length: cut }, (_, i) => h('div.photo-strip', null, photos.slice(i * per, (i + 1) * per).map(ph => fig(ph, { shape: 1.25 }))));
    body = cut === 1 ? [strips[0], head, words] : [head, h('div.strips', null, strips), words];
  } else if (layout === 'prints') {
    body = [head, h('div.prints', { class: photos.length === 1 ? 'one' : '' }, photos.map(ph => fig(ph, { shape: 1 }))), words];
  } else body = [head, h('div.mosaic', null, rows(photos, 2)), words];

  const medal = page.first && layout !== 'months' && !isBlank(page) && h('div.medal', { 'aria-hidden': 'true' }, h('i'));
  return h('article.page', { class: `l-${layout}${photos.length ? '' : ' no-photos'} m-${mode}${medal ? ' has-medal' : ''}` }, ...[].concat(body), slips, medal);
}

export function monthsEl(page, kind, onslot) {
  return h('div.months', null, Array.from({ length: 12 }, (_, i) => {
    const slot = i + 1, ph = page.photos.find(p => p.slot === slot);
    const inside = [ph ? frame(ph, { shape: 1, kind: 'thumb' }) : h('div.frame.empty', null, onslot && icon('plus')),
      h('strong', null, monthName(slot)), ph?.caption.trim() && h('span', null, ph.caption)];
    return onslot ? h('button.month', { onclick: () => onslot(slot, ph), 'aria-label': monthName(slot) + (ph ? '' : ', add a photo') }, inside) : h('div.month', null, inside);
  }));
}

// ---------- notes: an open slip of paper, or an envelope until its day comes

export function noteEl(page, n, mode) {
  if (isSealed(n) || isWaiting(n)) {
    const ready = isWaiting(n) && mode === 'view';
    const env = h(ready || mode === 'view' ? 'button.envelope' : 'div.envelope', { class: ready ? 'ready' : '' },
      h('span.flap'), h('span.wax', null, h('i'), h('i')), h('span.env-text', null,
        h('strong', null, isWaiting(n) ? 'This note can be opened' : 'A sealed note'),
        h('span', null, isWaiting(n) ? (mode === 'view' ? 'Tap to open it' : 'It is ready') : 'Opens ' + showDay(n.until))));
    if (mode === 'view') env.addEventListener('click', () => ready ? openNote(page, n, env) : sealedInfo(page, n));
    return env;
  }
  return h('div.slip', null, h('p', null, n.text), n.from.trim() && h('span.from', null, '— ' + n.from));
}

async function openNote(page, n, env) {
  if (env.dataset.opening) return;
  env.dataset.opening = 1;
  n.opened = Date.now();
  await putPage(page, { count: false });
  await letterScene(n, env);
  const open = noteEl(page, n, 'view');
  open.classList.add('enter');
  env.replaceWith(open);
}

function sealedInfo(page, n) {
  const mine = n.by === S.set.device;
  sheet('Sealed until ' + showDay(n.until), close => [
    h('p.sheet-text', null, mine
      ? 'You wrote this note on this phone, so you can still read it or change it. Anyone you send the book to will only see the envelope until the day comes.'
      : 'This envelope opens by itself when the day comes. No peeking.'),
    h('div.stack', null,
      mine && h('button.btn.primary', { onclick: async () => { close(); const { noteSheet } = await import('./editor.js'); noteSheet(page, n); } }, 'Read or change it'),
      h('button.btn', { onclick: close }, 'Close')),
  ]);
}

// ---------- look at one photo, whole and full screen

export function lightbox(list, at) {
  let i = at;
  const stage = h('div.lb-stage');
  const cap = h('p.lb-cap');
  const show = async () => {
    const ph = list[i];
    const url = await photoURL(ph.photo, 'full');
    stage.replaceChildren(h('img', { src: url, alt: ph.caption || 'Photo' }));
    cap.textContent = ph.caption;
    dlg.querySelector('.lb-count').textContent = list.length > 1 ? `${i + 1} of ${list.length}` : '';
  };
  const go = d => { i = (i + d + list.length) % list.length; show(); };
  const dlg = h('dialog.lightbox', { 'aria-label': 'Photo' }, stage, cap,
    h('div.lb-bar', null,
      list.length > 1 ? h('button.round', { 'aria-label': 'Previous photo', onclick: () => go(-1) }, icon('back')) : h('span'),
      h('span.lb-count'),
      h('button.round', { 'aria-label': 'Close', onclick: () => dlg.close() }, icon('close')),
      list.length > 1 && h('button.round', { 'aria-label': 'Next photo', onclick: () => go(1) }, icon('next'))));
  swipe(stage, d => list.length > 1 && go(d));
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
  document.body.append(dlg);
  dlg.showModal();
  dlg.tabIndex = -1;
  dlg.focus();
  show();
}

export function swipe(el, go) {
  let from = null;
  el.addEventListener('touchstart', e => {
    const t = e.touches[0];
    // The very left edge belongs to the phone's own "back" swipe.
    from = e.touches.length === 1 && t.clientX > 26 ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (!from || e.touches.length) return;
    const t = e.changedTouches[0], dx = t.clientX - from.x, dy = t.clientY - from.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - from.at < 900) go(dx < 0 ? 1 : -1);
    from = null;
  }, { passive: true });
}

export async function deletePage(page, after) {
  const what = page.first && !isBlank(page) ? 'this page and what is on it' : 'this page';
  if (!await ask('Delete ' + what + '?', 'It moves to Recently deleted, where you can bring it back for 30 days.', 'Delete', { danger: true, no: 'Keep it' })) return;
  page.deleted = Date.now();
  await putPage(page, { count: false });
  after?.();
  toast('Page deleted.', 'Undo', async () => {
    delete page.deleted;
    await putPage(page, { count: false });
    dispatchEvent(new Event('refresh'));
  });
}
