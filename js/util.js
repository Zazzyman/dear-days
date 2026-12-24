// Small helpers shared by every screen. Text from people always goes in as
// plain text (never as HTML), so nothing typed into a page can run as code.

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, props, ...kids) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name);
  if (classes.length) el.className = classes.join(' ');
  for (const [key, val] of Object.entries(props || {})) {
    if (val == null || val === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), val);
    else if (key === 'style') for (const [p, v] of Object.entries(val)) el.style.setProperty(p, v);
    else if (key === 'data') Object.assign(el.dataset, val);
    else if (key === 'class') el.classList.add(...val.split(' ').filter(Boolean));
    else if (['value', 'checked', 'disabled', 'hidden', 'htmlFor', 'multiple'].includes(key)) el[key] = val;
    else el.setAttribute(key, val === true ? '' : val);
  }
  add(el, kids);
  return el;
}

function add(el, kids) {
  for (const kid of kids) {
    if (kid == null || kid === false) continue;
    if (Array.isArray(kid)) add(el, kid);
    else el.append(kid);
  }
}

const PATHS = {
  book: 'M5 4.5h11.5a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11.5',
  time: 'M6 3v3.2M6 10.6v2.8M6 17.8V21M8.2 8.4a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0zM8.2 15.6a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0zM12 8.4h8M12 15.6h5.5',
  plus: 'M12 5v14M5 12h14',
  find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  heart: 'M12 19.5S4.5 15 4.5 9.6A4 4 0 0 1 12 7.6a4 4 0 0 1 7.5 2C19.5 15 12 19.5 12 19.5z',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M8.5 6v12M15.5 6v12',
  edit: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5z',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7',
  note: 'M4 6.5h16v11H4zM4 7l8 6 8-6',
  share: 'M12 14.5V4M8.5 7 12 3.5 15.5 7M7 10.5H5.5V20h13v-9.5H17',
  load: 'M12 4v10.5M8.5 11l3.5 3.5 3.5-3.5M5 19.5h14',
  print: 'M7 9V4.5h10V9M7 16.5H4.5V9h15v7.5H17M7 14h10v5.5H7z',
  grip: 'M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cal: 'M5 6.5h14V19H5zM5 10.5h14M9 4v4M15 4v4',
  image: 'M4.5 5.5h15v13h-15zM4.5 16l4.5-4.5 4 4 2.5-2.5 4 4M15 9.5h.01',
  crop: 'M7.5 3.5v13h13M3.5 7.5h13v13',
  turn: 'M18.5 12a6.5 6.5 0 1 1-2-4.7M18.5 4v4h-4',
  info: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 11.5V16M12 8.2h.01',
  safe: 'M12 3.5l7 2.5v5.5c0 4.3-2.9 7.4-7 9-4.1-1.6-7-4.7-7-9V6zM9 12l2.2 2.2L15.2 10',
  spark: 'M12 4c.8 4.6 3.4 7.2 8 8-4.6.8-7.2 3.4-8 8-.8-4.6-3.4-7.2-8-8 4.6-.8 7.2-3.4 8-8z',
  size: 'M4.5 6.5h15v4h-15zM4.5 13.5h15v4h-15zM7.5 8.5h.01M7.5 15.5h.01',
};
const FAT = new Set(['more', 'grip']);

export function icon(name, cls = '') {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon ' + cls);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name]);
  if (FAT.has(name)) path.setAttribute('stroke-width', '2.8');
  svg.append(path);
  return svg;
}

// ---------- ids, numbers, checks

export function uid() {
  return [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
}

export function bytes(n) {
  if (n < 1000) return '0 MB';
  if (n < 1e6) return Math.max(1, Math.round(n / 1e3)) + ' KB';
  if (n < 1e9) return (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
  return (n / 1e9).toFixed(1) + ' GB';
}

export const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- dates. A day is always the text YYYY-MM-DD in the phone's own time.

const two = n => String(n).padStart(2, '0');
export const dayOf = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const today = () => dayOf(new Date());

export function validDay(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || '');
  if (!m || +m[1] < 1850 || +m[1] > 2200) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return dayOf(d) === s ? s : null;
}

const asDate = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
const FORMATS = {
  long: { year: 'numeric', month: 'long', day: 'numeric' },
  short: { year: 'numeric', month: 'short', day: 'numeric' },
  monthDay: { month: 'long', day: 'numeric' },
  month: { month: 'long' },
  mon: { month: 'short' },
};
export const showDay = (day, style = 'long') =>
  new Intl.DateTimeFormat(undefined, FORMATS[style]).format(asDate(day));

export function shiftDay(day, n) {
  const d = asDate(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
}

// ---------- sheets, questions, toasts

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function sheet(title, body, { cls = '', onclose } = {}) {
  const dlg = h('dialog.sheet', { class: cls, 'aria-label': title || 'Options' });
  const busy = dlg.classList.contains('working'); // a job is running, so a stray tap must not close it
  let pulled = 0;
  const close = () => { if (dlg.open) { slideAway(dlg, pulled); dlg.close(); } };
  dlg.append(...(busy ? [] : [h('div.sheet-grab', { 'aria-hidden': 'true' })]), h('div.sheet-in', null,
    title && h('h2.sheet-title', null, title),
    typeof body === 'function' ? body(close) : body));
  dlg.addEventListener('click', e => { if (e.target === dlg && !busy) close(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); if (!busy) close(); });
  dlg.addEventListener('close', () => { dlg.remove(); onclose?.(); });
  if (!busy) pullDown(dlg, y => { pulled = y; }, close);
  document.body.append(dlg);
  dlg.showModal();
  // Don't pop the keyboard up just because a sheet opened.
  if (!dlg.querySelector('[autofocus]')) { dlg.tabIndex = -1; dlg.focus(); }
  dlg.closeSheet = close;
  return dlg;
}

// The sheet itself closes at once; what is seen sliding away is only a picture of it.
function slideAway(dlg, from) {
  if (still()) return;
  const box = dlg.getBoundingClientRect(), ghost = h('div.sheet.ghost', { 'aria-hidden': 'true', inert: true }), dim = h('div.backdrop-ghost', { 'aria-hidden': 'true' });
  const y = dlg.scrollTop;
  ghost.append(...dlg.childNodes);
  Object.assign(ghost.style, { inset: 'auto', left: box.left + 'px', top: box.top - from + 'px', width: box.width + 'px', height: box.height + 'px', margin: 0, maxWidth: 'none' });
  document.body.append(dim, ghost);
  ghost.scrollTop = y;
  const o = { duration: 280, easing: 'cubic-bezier(.4,.1,.7,.6)', fill: 'forwards' };
  dim.animate({ opacity: [1, 0] }, o);
  ghost.animate({ transform: [`translateY(${from}px)`, `translateY(${innerHeight - box.top + from + 20}px)`] }, o);
  setTimeout(() => { dim.remove(); ghost.remove(); }, 280);
}

function pullDown(dlg, tell, close) {
  let y0 = null, y = 0, t0 = 0;
  dlg.addEventListener('touchstart', e => { if (e.target.closest('.sheet-grab, .sheet-title')) { y0 = e.touches[0].clientY; t0 = e.timeStamp; y = 0; } }, { passive: true });
  dlg.addEventListener('touchmove', e => {
    if (y0 === null) return;
    e.preventDefault();
    y = e.touches[0].clientY - y0;
    y = y < 0 ? y / 6 : y;
    dlg.style.transform = `translateY(${y}px)`;
  }, { passive: false });
  const end = e => {
    if (y0 === null) return;
    y0 = null;
    if (e.type === 'touchend' && (y > 110 || (y > 30 && y / (e.timeStamp - t0) > .5))) { tell(y); close(); return; }
    dlg.style.transform = '';
    if (y) dlg.animate({ transform: [`translateY(${y}px)`, 'none'] }, { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' });
  };
  dlg.addEventListener('touchend', end);
  dlg.addEventListener('touchcancel', end);
}

export function ask(title, text, yes, { danger = false, no = 'Not now' } = {}) {
  return new Promise(resolve => {
    let answer = false;
    sheet(title, close => [
      h('p.sheet-text', null, text),
      h('div.stack', null,
        h('button.btn.primary', { class: danger ? 'danger' : '', onclick: () => { answer = true; close(); } }, yes),
        h('button.btn', { onclick: close }, no)),
    ], { onclose: () => resolve(answer) });
  });
}

export function tell(title, text) {
  return new Promise(resolve => sheet(title, close => [
    ...[].concat(text).map(t => h('p.sheet-text', null, t)),
    h('div.stack', null, h('button.btn.primary', { onclick: close }, 'OK')),
  ], { onclose: resolve }));
}

let toastTimer;
export function toast(text, action, run) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  clearTimeout(toastTimer);
  const el = h('div.toast', { role: 'status' }, h('span', null, text),
    action && h('button', { onclick: () => { el.remove(); run(); } }, action));
  const dialogs = document.querySelectorAll('dialog[open]');
  (dialogs[dialogs.length - 1] || document.body).append(el);
  toastTimer = setTimeout(() => el.remove(), action ? 8000 : 3500);
}

export function menu(title, items) {
  return sheet(title, close => h('div.menu', null, items.filter(Boolean).map(([ic, label, run, cls]) =>
    h('button.menu-row', { class: cls || '', onclick: () => { close(); run(); } }, icon(ic), h('span', null, label)))));
}

// ---------- a date button. iPhones show an empty date box with no words, so the
// real date input sits invisibly on top of a plain label.

export function dateField({ value = '', empty = 'Add a date', label = 'Date', min, onchange }) {
  const text = h('span');
  const input = h('input', { type: 'date', value, min, 'aria-label': label });
  const clear = h('button.date-clear', { type: 'button', 'aria-label': 'Remove the date', onclick: () => el.set('', true) }, icon('close'));
  const el = h('div.date-field', null, icon('cal'), text, input, clear);
  const day = () => validDay(input.value) || '';
  const paint = () => {
    text.textContent = day() ? showDay(day()) : empty;
    el.classList.toggle('is-empty', !day());
    clear.hidden = !input.value;
  };
  el.set = (v, fire) => { input.value = v || ''; paint(); if (fire) onchange?.(input.value); };
  Object.defineProperty(el, 'value', { get: day });
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* the phone opens it itself */ } });
  // Safari says "input" while the day is being picked and "change" only once the field is left.
  for (const said of ['input', 'change']) input.addEventListener(said, () => { paint(); onchange?.(day()); });
  paint();
  return el;
}

export function field(label, control, hint) {
  const id = 'f' + uid();
  if (/INPUT|TEXTAREA|SELECT/.test(control.tagName)) control.id = id;
  return h('div.field', null, h('label', { htmlFor: id }, label), control, hint && h('p.hint', null, hint));
}

export function grow(area) {
  const fit = () => { area.style.height = 'auto'; area.style.height = area.scrollHeight + 2 + 'px'; };
  area.addEventListener('input', fit);
  requestAnimationFrame(fit);
  return area;
}

// ---------- drag to reorder. The dragged item stays put in the page and its
// neighbours move around it, which keeps the finger attached on iPhones.

export function sortable(box, itemSel, done) {
  const items = () => [...box.querySelectorAll(itemSel)];
  const moveTo = (it, other) => {
    const list = items();
    if (list.indexOf(other) < list.indexOf(it)) {
      while (it.previousElementSibling && it.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_PRECEDING) it.after(it.previousElementSibling);
    } else {
      while (it.nextElementSibling && it.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) it.before(it.nextElementSibling);
    }
  };
  box.addEventListener('keydown', e => {
    const it = e.target.closest('.grip') && e.target.closest(itemSel);
    if (!it) return;
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    const other = step && items()[items().indexOf(it) + step];
    if (!other) return;
    e.preventDefault();
    moveTo(it, other);
    done(items());
  });
  box.addEventListener('pointerdown', e => {
    const grip = e.target.closest('.grip');
    const it = grip && grip.closest(itemSel);
    if (!it || e.button > 0) return;
    e.preventDefault();
    const start = it.getBoundingClientRect();
    const off = { x: e.clientX - start.left, y: e.clientY - start.top };
    let at = { x: e.clientX, y: e.clientY }, live = true;
    const before = items();
    it.classList.add('dragging');
    const place = () => {
      it.style.transform = '';
      const r = it.getBoundingClientRect();
      it.style.transform = `translate(${at.x - off.x - r.left}px, ${at.y - off.y - r.top}px)`;
    };
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      at = { x: ev.clientX, y: ev.clientY };
      const over = items().find(o => {
        if (o === it) return false;
        const r = o.getBoundingClientRect();
        return at.x > r.left && at.x < r.right && at.y > r.top && at.y < r.bottom;
      });
      if (over) moveTo(it, over);
      place();
    };
    const scroll = () => {
      if (!live) return;
      const edge = 90, vh = innerHeight;
      const dy = at.y < edge ? at.y - edge : at.y > vh - edge ? at.y - (vh - edge) : 0;
      if (dy) { scrollBy(0, dy / 6); place(); }
      requestAnimationFrame(scroll);
    };
    const end = ev => {
      if (ev.pointerId !== e.pointerId) return;
      live = false;
      for (const [t, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) window.removeEventListener(t, f);
      it.classList.remove('dragging');
      it.style.transform = '';
      const after = items();
      if (after.some((x, i) => x !== before[i])) done(after);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    requestAnimationFrame(scroll);
  });
}

// ---------- sending a finished file. iPhones only allow the share menu right
// after a tap, so the file is built first and a button sends it.

export function canShare(file) {
  if (/Windows/.test(navigator.userAgent)) return false; // saving to Downloads is simpler there
  try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; }
}

export async function shareFile(file) {
  if (canShare(file)) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

export const isPhoneApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
