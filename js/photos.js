// Taking photos in: read the photo's own date, shrink it, save it, show it.

import { S, putPhotos, readPhoto } from './store.js';
import { h, uid, crc32, validDay } from './util.js';

const LONG = 2400;      // long side in pixels: 8 inches at 300 dots per inch
const SMALL = 640;      // for lists and quick previews
const QUALITY = 0.84;

// ---------- the date a photo was taken

function find(u8, text, from = 0, to = u8.length) {
  const a = [...text].map(c => c.charCodeAt(0));
  outer: for (let i = from; i <= to - a.length; i++) {
    for (let j = 0; j < a.length; j++) if (u8[i + j] !== a[j]) continue outer;
    return i;
  }
  return -1;
}

function dateFromTiff(u8, base) {
  const v = new DataView(u8.buffer, u8.byteOffset + base);
  const le = v.getUint16(0) === 0x4949;
  if (!le && v.getUint16(0) !== 0x4d4d) return null;
  const u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
  const read = (ifd, want) => {
    const found = {};
    const n = u16(ifd);
    for (let i = 0; i < n && i < 400; i++) {
      const e = ifd + 2 + i * 12, tag = u16(e);
      if (!want.includes(tag)) continue;
      if (tag === 0x8769) { found[tag] = u32(e + 8); continue; }
      const len = u32(e + 4), at = len > 4 ? u32(e + 8) : e + 8;
      let s = '';
      for (let k = 0; k < Math.min(len, 20); k++) s += String.fromCharCode(v.getUint8(at + k));
      found[tag] = s;
    }
    return found;
  };
  const main = read(u32(4), [0x8769, 0x0132]);
  const more = main[0x8769] ? read(main[0x8769], [0x9003, 0x9004]) : {};
  for (const s of [more[0x9003], more[0x9004], main[0x0132]]) {
    const m = /^(\d{4})[:\-/](\d\d)[:\-/](\d\d)/.exec(s || '');
    const day = m && validDay(`${m[1]}-${m[2]}-${m[3]}`);
    if (day) return day;
  }
  return null;
}

export async function photoDate(file) {
  try {
    // JPEG keeps it near the start. HEIC, PNG and WebP can keep it anywhere.
    const jpeg = /jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name || '');
    const u8 = new Uint8Array(await file.slice(0, jpeg ? 400000 : 60e6).arrayBuffer());
    for (const mark of ['Exif\0\0', 'eXIf', 'EXIF']) {
      let at = -1;
      while ((at = find(u8, mark, at + 1)) >= 0) {
        let base = at + mark.length;
        if (mark === 'EXIF') base += 4;
        if (mark !== 'Exif\0\0' && find(u8, 'Exif\0\0', base, base + 6) === base) base += 6;
        try { const day = dateFromTiff(u8, base); if (day) return { day, from: 'photo' }; } catch { /* keep looking */ }
      }
    }
  } catch { /* no date then */ }
  const m = /(?:^|\D)((?:19|20)\d\d)[-_.]?(\d\d)[-_.]?(\d\d)(?:\D|$)/.exec(file.name || '');
  const day = m && validDay(`${m[1]}-${m[2]}-${m[3]}`);
  return day ? { day, from: 'name' } : { day: '', from: '' };
}

// ---------- shrink and save

export async function decode(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('This picture could not be opened')); img.src = url; });
    await img.decode().catch(() => {}); // big photos sometimes refuse this step on iPhones, and it is optional
    if (!img.naturalWidth) throw new Error('empty');
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

function draw(src, sw, sh, w, hh, turn = false) {
  const c = document.createElement('canvas');
  c.width = turn ? hh : w;
  c.height = turn ? w : hh;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  if (turn) { g.translate(hh, 0); g.rotate(Math.PI / 2); }
  g.drawImage(src, 0, 0, sw, sh, 0, 0, w, hh);
  return c;
}
export const toJpeg = (canvas, q) => new Promise((res, rej) =>
  canvas.toBlob(b => b ? res(b) : rej(new Error('This phone ran out of room for a moment')), 'image/jpeg', q));

async function store(img, taken, turn) {
  const W = img.naturalWidth, H = img.naturalHeight;
  // Wide panoramas get extra length so they stay sharp top to bottom.
  const long = Math.max(W, H), short = Math.min(W, H);
  const k = Math.min(1, Math.max(LONG / long, Math.min(1350 / short, 5000 / long)));
  const big = draw(img, W, H, Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), turn);
  const ks = Math.min(1, SMALL / Math.max(big.width, big.height));
  const tiny = draw(big, big.width, big.height, Math.max(1, Math.round(big.width * ks)), Math.max(1, Math.round(big.height * ks)));
  const full = await (await toJpeg(big, QUALITY)).arrayBuffer();
  const thumb = await (await toJpeg(tiny, 0.74)).arrayBuffer();
  const meta = { id: uid(), w: big.width, h: big.height, size: full.byteLength, small: thumb.byteLength, crc: crc32(new Uint8Array(full)), crcSmall: crc32(new Uint8Array(thumb)), taken: taken || '', added: Date.now() };
  big.width = tiny.width = 0; // hand the memory back straight away
  // The same photo picked twice is only kept once.
  for (const m of S.photos.values()) if (m.crc === meta.crc && m.size === meta.size) return m;
  await putPhotos([{ meta, full, thumb }]);
  return meta;
}

export async function takeIn(file) {
  const { day, from } = await photoDate(file);
  const meta = await store(await decode(file), day, false);
  return { meta, day, from };
}

export async function turnPhoto(id) {
  const old = S.photos.get(id);
  const img = await decode(new Blob([await readPhoto(id)], { type: 'image/jpeg' }));
  return store(img, old.taken, true);
}

// Asks the phone for photos. Resolves to a list, empty if she backs out.
export function pickPhotos(multiple = true) {
  return new Promise(res => {
    const input = h('input.pick', { type: 'file', accept: 'image/*', multiple, 'aria-hidden': 'true', tabindex: '-1' });
    const finish = list => { input.remove(); res(list); };
    input.addEventListener('change', () => finish([...input.files]));
    input.addEventListener('cancel', () => finish([]));
    document.querySelectorAll('input.pick').forEach(i => i.remove());
    document.body.append(input);
    input.click();
  });
}

// Takes in many photos one at a time so the phone never holds them all at once.
export async function takeInAll(files, { step, each, stopped = () => false }) {
  const bad = [];
  let full = false;
  for (let i = 0; i < files.length; i++) {
    if (stopped()) break;
    step?.(i, files.length);
    try { await each(await takeIn(files[i]), i); }
    catch (e) {
      if (e?.name === 'QuotaExceededError') { full = true; break; }
      bad.push(files[i].name || 'photo ' + (i + 1));
    }
    await new Promise(r => setTimeout(r));
  }
  step?.(files.length, files.length);
  return { bad, full };
}

// ---------- showing photos

const urls = new Map();
const LIMIT = { full: 14, thumb: 260 };
export async function photoURL(id, kind = 'thumb') {
  const key = kind + id;
  if (urls.has(key)) { const u = urls.get(key); urls.delete(key); urls.set(key, u); return u; }
  const data = await readPhoto(id, kind);
  if (!data) return '';
  const url = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));
  urls.set(key, url);
  const same = [...urls.keys()].filter(k => k.startsWith(kind));
  for (const k of same.slice(0, Math.max(0, same.length - LIMIT[kind]))) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); }
  return url;
}

const lazy = new IntersectionObserver(seen => {
  for (const e of seen) if (e.isIntersecting) { lazy.unobserve(e.target); e.target.fill(); }
}, { rootMargin: '800px' });

export function photoImg(id, kind, alt = '') {
  const img = h('img', { alt, draggable: 'false' });
  const ready = urls.get('full' + id) && kind === 'full' ? 'full' : urls.get('thumb' + id) ? 'thumb' : '';
  if (ready) { img.src = urls.get(ready + id); img.classList.add('here'); if (ready === kind) { img.fill = () => {}; return img; } }
  img.fill = async () => {
    const small = await photoURL(id, 'thumb');
    if (small) img.src = small;
    if (kind === 'full') {
      const url = await photoURL(id, 'full');
      if (!url) return;
      const next = new Image(), got = new Promise((ok, no) => { next.onload = ok; next.onerror = no; });
      next.src = url;
      // On a page with very many photos the small one may simply have to do.
      try { await got; await next.decode().catch(() => {}); img.src = url; img.classList.add('sharp'); } catch { /* keep the small one */ }
    }
  };
  if (kind === 'full') img.fill(); else lazy.observe(img);
  return img;
}

// The part of a photo that shows: its crop, tightened to a frame shape if needed.
export function visible(ph, shape) {
  const m = S.photos.get(ph.photo) || { w: 4, h: 3 };
  const c = ph.crop || { x: 0, y: 0, w: 1, h: 1 };
  const cw = c.w * m.w, ch = c.h * m.h;
  if (!shape) return { ...c, shape: cw / ch };
  const w = Math.min(cw, ch * shape), hh = w / shape;
  // Uncropped tall photos keep more of the top, where faces usually are.
  return { x: c.x + (cw - w) / 2 / m.w, y: c.y + (ch - hh) * (ph.crop ? 0.5 : 0.35) / m.h, w: w / m.w, h: hh / m.h, shape };
}

export function frame(ph, { shape, kind = 'full', cls = '' } = {}) {
  const v = visible(ph, shape);
  const img = photoImg(ph.photo, kind, ph.caption || 'Photo');
  const pc = n => (n * 100).toFixed(3) + '%';
  img.style.width = pc(1 / v.w);
  img.style.height = pc(1 / v.h);
  img.style.left = pc(-v.x / v.w);
  img.style.top = pc(-v.y / v.h);
  return h('div.frame', { class: cls, style: { 'aspect-ratio': String(v.shape.toFixed(4)) } }, img);
}

// Splits photos into neat rows where every row fills the full width.
export function rowsOf(shapes, target = 2) {
  const n = shapes.length, best = [0], cut = [0];
  for (let i = 1; i <= n; i++) {
    best[i] = Infinity;
    for (let j = Math.max(0, i - 4); j < i; j++) {
      const sum = shapes.slice(j, i).reduce((a, b) => a + b, 0);
      const cost = best[j] + Math.log(sum / target) ** 2 + (sum < 1.1 ? 1 : 0);
      if (cost < best[i]) { best[i] = cost; cut[i] = j; }
    }
  }
  const rows = [];
  for (let i = n; i > 0; i = cut[i]) rows.unshift(Array.from({ length: i - cut[i] }, (_, k) => cut[i] + k));
  return rows;
}
