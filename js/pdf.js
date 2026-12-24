// Makes the printable book on the phone itself. Each sheet is drawn at print
// size, one at a time, then wrapped into a normal PDF.

import { S, chapterPages, isSealed, isShort, isWaiting, monthName } from './store.js';
import { photoURL, visible, rowsOf, toJpeg } from './photos.js';
import { showDay } from './util.js';
import { SUNRISE, linen } from './render.js';

const DPI = 230, K = DPI / 72; // everything below is in points, 72 to an inch
const PAPERS = { letter: [612, 792], a4: [595, 842] };
const INK = '#2b2a26', SOFT = '#6d685d', LINE = '#cfcabd';
const SERIF = '"Averia Serif Libre", "Iowan Old Style", Georgia, serif';
const HAND = 'Mynerve, "Bradley Hand", "Segoe Print", cursive';
// The book's own colors, straight from the style sheet.
const tint = name => getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim();

// ---------- the PDF wrapper

class Pdf {
  constructor(w, h) { this.w = w; this.h = h; this.parts = []; this.at = 0; this.refs = []; this.kids = []; this.write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'); }
  write(x) {
    const u = typeof x === 'string' ? Uint8Array.from(x, c => c.charCodeAt(0)) : x;
    this.parts.push(u);
    this.at += u.size ?? u.length;
  }
  obj(n, body) { this.refs[n] = this.at; this.write(`${n} 0 obj\n`); [].concat(body).forEach(b => this.write(b)); this.write('\nendobj\n'); }
  page(jpeg, pw, ph) {
    const n = 4 + this.kids.length * 3;
    this.kids.push(n);
    const draw = `q ${this.w} 0 0 ${this.h} 0 0 cm /P Do Q`;
    this.obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.w} ${this.h}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    this.obj(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    this.obj(n + 2, [`<< /Type /XObject /Subtype /Image /Width ${pw} /Height ${ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg, '\nendstream']);
  }
  finish(title) {
    const hex = 'FEFF' + [...Array(title.length)].map((_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('');
    this.obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    this.obj(2, `<< /Type /Pages /Count ${this.kids.length} /Kids [${this.kids.map(k => k + ' 0 R').join(' ')}] >>`);
    this.obj(3, `<< /Title <${hex}> /Producer (Dear Days) >>`);
    const start = this.at, n = 4 + this.kids.length * 3;
    let x = `xref\n0 ${n}\n0000000000 65535 f \n`;
    for (let i = 1; i < n; i++) x += String(this.refs[i]).padStart(10, '0') + ' 00000 n \n';
    this.write(x + `trailer\n<< /Size ${n} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF`);
    return new Blob(this.parts, { type: 'application/pdf' });
  }
}

// ---------- drawing helpers

const load = async (id, kind = 'full') => {
  const url = await photoURL(id, kind);
  if (!url) return null;
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => {});
  return img.naturalWidth ? img : null;
};

async function picture(g, ph, x, y, w, h) {
  const img = await load(ph.photo);
  const v = visible(ph, w / h);
  if (!img) { g.fillStyle = '#e8e5db'; g.fillRect(x, y, w, h); return; }
  g.drawImage(img, v.x * img.naturalWidth, v.y * img.naturalHeight, v.w * img.naturalWidth, v.h * img.naturalHeight, x, y, w, h);
}

function wrap(g, font, text, widthAt) {
  g.font = font;
  const lines = [];
  const width = () => widthAt(lines.length);
  for (const para of text.replace(/\r/g, '').split('\n')) {
    let line = '';
    for (let word of para.split(/(\s+)/)) {
      if (g.measureText(line + word).width <= width() || !word.trim()) { line += word; continue; }
      if (line.trim()) { lines.push(line.trimEnd()); line = ''; }
      while (g.measureText(word).width > width() && [...word].length > 1) {
        const ch = [...word];
        let k = ch.length;
        while (k > 1 && g.measureText(ch.slice(0, k).join('')).width > width()) k--;
        lines.push(ch.slice(0, k).join(''));
        word = ch.slice(k).join('');
      }
      line = word;
    }
    lines.push(line.trimEnd());
  }
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

function corners(g, x, y, w, h, s) {
  g.fillStyle = '#3a3833';
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    const o = 4;
    g.beginPath();
    g.moveTo(cx - o * dx, cy - o * dy);
    g.lineTo(cx + s * dx, cy - o * dy);
    g.lineTo(cx - o * dx, cy + s * dy);
    g.fill();
  }
}

function shadowed(g, run) {
  g.save();
  g.shadowColor = 'rgba(40,34,20,.28)';
  g.shadowBlur = 5 * K;
  g.shadowOffsetY = 1.5 * K;
  run();
  g.restore();
}

// Gold leaf: light running across it, like on the cover.
const FOIL = [[0, 'f1'], [.14, 'f2'], [.24, 'f3'], [.33, 'f2'], [.45, 'f1'], [.58, 'f2'], [.68, 'f3'], [.78, 'f2'], [1, 'f1']];
function foil(g, x, w, shift = .35) {
  const l = g.createLinearGradient(x - w * shift, 0, x + w * (1.6 - shift), w * .4);
  for (const [at, name] of FOIL) l.addColorStop(at, tint(name));
  return l;
}
function emblem(g, cx, cy, size, paint, weight = 3) {
  g.save();
  g.translate(cx - size / 2, cy - size / 2); g.scale(size / 100, size / 100);
  g.strokeStyle = paint; g.lineWidth = weight; g.lineCap = g.lineJoin = 'round';
  g.stroke(new Path2D(SUNRISE));
  g.restore();
}
const round = (g, cx, cy, r, stops, ox = -.36, oy = -.44) => {
  const l = g.createRadialGradient(cx + r * ox, cy + r * oy, 0, cx, cy, r * 1.25);
  stops.forEach(([at, color]) => l.addColorStop(at, color));
  g.fillStyle = l; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
};

// The gold seal on a baby's first.
function medal(g, cx, cy, r) {
  shadowed(g, () => { g.fillStyle = tint('f1'); g.beginPath(); for (let i = 0; i < 96; i++) { const a = i / 96 * 6.2832, k = i % 2 ? r : r * .955; g.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k); } g.fill(); });
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * 6.2832, shine = Math.abs(Math.sin(a * 2 + .6));
    g.fillStyle = tint(shine > .8 ? 'f3' : shine > .35 ? 'f2' : 'f1');
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r * .95, a, a + .085); g.fill();
  }
  g.fillStyle = 'rgba(60,38,8,.35)'; g.beginPath(); g.arc(cx, cy, r * .79, 0, 7); g.fill();
  round(g, cx, cy, r * .765, [[0, tint('f3')], [.5, tint('f2')], [1, tint('f1')]]);
  emblem(g, cx + .2, cy + .5, r * 1.02, 'rgba(255,255,255,.5)', 3.4);
  emblem(g, cx, cy, r * 1.02, 'rgba(82,54,14,.85)', 3.4);
}

// Red wax with the little sun pressed into it.
function wax(g, cx, cy, r) {
  shadowed(g, () => {
    g.fillStyle = '#8f241f'; g.beginPath();
    for (let i = 0; i <= 60; i++) { const a = i / 60 * 6.2832, k = r * (1 + .035 * Math.sin(a * 3 + 1) + .025 * Math.sin(a * 5)); g.lineTo(cx + Math.cos(a) * k, cy + Math.sin(a) * k); }
    g.fill();
  });
  round(g, cx, cy, r * .95, [[0, '#d0564c'], [.35, '#a9302a'], [1, '#7c1c18']]);
  g.strokeStyle = 'rgba(60,8,6,.5)'; g.lineWidth = r * .07; g.beginPath(); g.arc(cx, cy, r * .7, 0, 7); g.stroke();
  round(g, cx, cy, r * .67, [[0, '#b63c34'], [1, '#8d2520']], .3, .4);
  emblem(g, cx + .3, cy + .6, r * .98, 'rgba(255,190,175,.35)', 4);
  emblem(g, cx, cy, r * .98, 'rgba(58,6,4,.72)', 4);
}

// ---------- one memory page, as a list of pieces that can flow over sheets

function pieces(g, page, W, f, letterPhotoW) {
  const list = [];
  const push = (h, draw, extra) => list.push({ h, draw, ...extra });
  const text = (str, font, lh, color, x = 0, w = W, align = 'left', ruled) => {
    for (const line of wrap(g, font, str, () => w)) push(lh, (cx, y) => {
      if (ruled) { g.strokeStyle = LINE; g.lineWidth = .5; g.beginPath(); g.moveTo(cx, y + lh * .86); g.lineTo(cx + w, y + lh * .86); g.stroke(); }
      g.font = font; g.fillStyle = color; g.textAlign = align;
      g.fillText(line, align === 'center' ? cx + x + w / 2 : cx + x, y + lh * .74);
      g.textAlign = 'left';
    });
  };
  const gap = h => push(h, null, { gap: true });
  const L = page.layout, photos = page.photos;

  const captioned = (ph, w, size = 10.5, font = `italic ${size}px ${SERIF}`) => ph.caption.trim() ? wrap(g, font, ph.caption, () => w) : [];
  const drawLines = (lines, font, lh, x, y, w) => {
    g.font = font; g.fillStyle = SOFT; g.textAlign = 'center';
    lines.forEach((l, i) => g.fillText(l, x + w / 2, y + lh * (i + .8)));
    g.textAlign = 'left';
  };
  const row = (idx, width, mount) => {
    const sp = 9, shapes = idx.map(i => visible(photos[i]).shape);
    let hh = (width - sp * (idx.length - 1)) / shapes.reduce((a, b) => a + b, 0);
    hh = Math.min(hh, 520 * f);
    const total = hh * shapes.reduce((a, b) => a + b, 0) + sp * (idx.length - 1);
    const caps = idx.map((i, k) => captioned(photos[i], hh * shapes[k]));
    const capH = Math.max(0, ...caps.map(c => c.length)) * 13.5;
    push(hh + (capH ? capH + 5 : 0), async (cx, y) => {
      let x = cx + (W - total) / 2;
      for (let k = 0; k < idx.length; k++) {
        const w = hh * shapes[k];
        shadowed(g, () => { g.fillStyle = '#fff'; g.fillRect(x, y, w, hh); });
        await picture(g, photos[idx[k]], x, y, w, hh);
        if (mount) corners(g, x, y, w, hh, 19);
        drawLines(caps[k], `italic 10.5px ${SERIF}`, 13.5, x, y + hh + 4, w);
        x += w + sp;
      }
    });
    gap(mount ? 14 : 9);
  };

  const heading = (align = 'left') => {
    const dated = page.date && showDay(page.date);
    if (page.title.trim()) { text(page.title, `25px ${SERIF}`, 30, INK, 0, W, align); gap(2); }
    if (dated) text(dated, `italic 12.5px ${SERIF}`, 17, SOFT, 0, W, align);
    if (page.title.trim() || dated) gap(12);
  };
  const words = align => { if (page.text.trim()) { text(page.text, `13.5px ${SERIF}`, 20.5, INK, 0, W, align); gap(12); } };

  if (L === 'big' && photos.length) {
    row([0], W * f, true);
    if (photos.length > 1) rowsOf(photos.slice(1).map(p => visible(p).shape), 3.4).forEach(r => row(r.map(i => i + 1), W * f));
    gap(6); heading('center'); words(isShort(page.text) ? 'center' : 'left');
  } else if (L === 'collage' && photos.length) {
    heading();
    rowsOf(photos.map(p => visible(p).shape), 2.3).forEach(r => row(r, W * f));
    gap(6); words();
  } else if (L === 'prints' && photos.length) {
    heading();
    const cols = photos.length < 3 ? photos.length : photos.length === 4 ? 2 : 3;
    const w = Math.min(230, (W - 18 * (cols - 1)) / cols) * f, pad = w * .055, inner = w - pad * 2;
    for (let i = 0; i < photos.length; i += cols) {
      const set = photos.slice(i, i + cols), size = Math.max(9.5, w * .07), font = `${size}px ${HAND}`;
      const caps = set.map(p => captioned(p, inner, size, font));
      const foot = Math.max(w * .16, Math.max(...caps.map(c => c.length)) * size * 1.25 + pad);
      push(inner + pad + foot, async (cx, y) => {
        let x = cx + (W - w * set.length - 18 * (set.length - 1)) / 2;
        for (let k = 0; k < set.length; k++) {
          const tilt = ((i + k) % 3 - 1) * .018;
          g.save();
          g.translate(x + w / 2, y + (inner + foot) / 2); g.rotate(tilt); g.translate(-w / 2, -(inner + foot) / 2);
          shadowed(g, () => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, inner + pad + foot); });
          await picture(g, set[k], pad, pad, inner, inner);
          drawLines(caps[k], font, size * 1.25, pad, pad + inner + pad * .4, inner);
          g.restore();
          x += w + 18;
        }
      });
      gap(16);
    }
    words();
  } else if (L === 'strip' && photos.length) {
    strips(g, page, W, f, { push, gap, heading, words, captioned, drawLines });
  } else if (L === 'months') {
    heading('center');
    const sp = 12, w = (W - sp * 2) / 3 * f, hh = w * .82, x0 = (W - w * 3 - sp * 2) / 2;
    for (let r = 0; r < 4; r++) {
      const slots = [1, 2, 3].map(c => r * 3 + c);
      const caps = slots.map(s => { const ph = photos.find(p => p.slot === s); return ph ? captioned(ph, w, 9.5) : []; });
      const foot = 15 + Math.max(...caps.map(c => c.length)) * 12;
      push(hh + foot, async (cx, y) => {
        for (let c = 0; c < 3; c++) {
          const x = cx + x0 + c * (w + sp), ph = photos.find(p => p.slot === slots[c]);
          if (ph) await picture(g, ph, x, y, w, hh);
          else { g.strokeStyle = LINE; g.lineWidth = .8; g.setLineDash([3, 3]); g.strokeRect(x, y, w, hh); g.setLineDash([]); }
          g.font = `11.5px ${SERIF}`; g.fillStyle = INK; g.textAlign = 'center';
          g.fillText(monthName(slots[c]), x + w / 2, y + hh + 11); g.textAlign = 'left';
          drawLines(caps[c], `italic 9.5px ${SERIF}`, 12, x, y + hh + 13, w);
        }
      });
      gap(9);
    }
    words();
  } else {
    // Letter, or any layout with no photos yet.
    if (page.date) { text(showDay(page.date), `italic 12.5px ${SERIF}`, 18, SOFT); gap(8); }
    if (page.title.trim()) { text(page.title, `23px ${HAND}`, 32, INK); gap(6); }
    if (page.text.trim()) { text(page.text, `16px ${HAND}`, 27, INK, 0, W, 'left', true); gap(16); }
    if (photos.length) rowsOf(photos.map(p => visible(p).shape), 3).forEach(r => row(r, letterPhotoW * f));
  }

  if (page.first && L !== 'months') { while (list.length && list[list.length - 1].gap) list.pop(); gap(8); push(58, (cx, y) => medal(g, cx + W - 32, y + 29, 27)); }
  for (const n of page.notes) slip(g, n, W, { push, gap });
  while (list.length && list[list.length - 1].gap) list.pop();
  return list;
}

function strips(g, page, W, f, { push, gap, heading, words, captioned, drawLines }) {
  const photos = page.photos;
  const across = photos.length <= 4 ? 1 : photos.length <= 8 ? 2 : 3;
  const sw = (across === 1 ? 206 : 176) * f, pad = 9 * f, inner = sw - pad * 2, ih = inner / 1.25;
  const build = set => {
    let h = pad;
    const cells = set.map(ph => { const caps = captioned(ph, inner, 9.5); const c = { ph, caps, y: h }; h += ih + (caps.length ? caps.length * 12 + 4 : 0) + pad; return c; });
    return { cells, h };
  };
  const drawStrip = async (s, x, y) => {
    shadowed(g, () => { g.fillStyle = '#fff'; g.fillRect(x, y, sw, s.h); });
    for (const c of s.cells) { await picture(g, c.ph, x + pad, y + c.y, inner, ih); drawLines(c.caps, `italic 9.5px ${SERIF}`, 12, x + pad, y + c.y + ih + 2, inner); }
  };
  if (across === 1) {
    const s = build(photos), tx = sw + 26, tw = W - tx;
    const side = [];
    let y = 4;
    const lines = (str, font, lh, color) => { for (const l of wrap(g, font, str, () => tw)) { side.push({ l, font, y, lh, color }); y += lh; } };
    if (page.title.trim()) { lines(page.title, `25px ${SERIF}`, 30, INK); y += 2; }
    if (page.date) lines(showDay(page.date), `italic 12.5px ${SERIF}`, 17, SOFT);
    y += 12;
    // Words sit beside the strip; anything longer carries on underneath it.
    let rest = '';
    if (page.text.trim()) {
      const font = `13.5px ${SERIF}`, all = wrap(g, font, page.text, () => tw), room = Math.floor((s.h - y) / 20.5);
      if (all.length <= Math.max(room, 0)) { all.forEach(l => { side.push({ l, font, y, lh: 20.5, color: INK }); y += 20.5; }); } else rest = page.text;
    }
    push(Math.max(s.h, y), async (cx, top) => {
      await drawStrip(s, cx, top);
      for (const t of side) { g.font = t.font; g.fillStyle = t.color; g.fillText(t.l, cx + tx, top + t.y + t.lh * .74); }
    });
    gap(16);
    if (rest) words();
    return;
  }
  heading();
  for (let i = 0; i < photos.length; i += 12) {
    const batch = photos.slice(i, i + 12), cols = Math.min(across, Math.ceil(batch.length / 4)), per = Math.ceil(batch.length / cols);
    const set = Array.from({ length: cols }, (_, c) => build(batch.slice(c * per, (c + 1) * per)));
    push(Math.max(...set.map(s => s.h)), async (cx, y) => {
      let x = cx + (W - sw * cols - 14 * (cols - 1)) / 2;
      for (const s of set) { await drawStrip(s, x, y); x += sw + 14; }
    });
    gap(16);
  }
  words();
}

function slip(g, n, W, { push, gap }) {
  gap(6);
  if (isSealed(n) || isWaiting(n)) {
    const w = 236, h = 146;
    push(h, (cx, y) => {
      const x = cx + (W - w) / 2, mid = x + w / 2, tip = y + h * .54;
      const side = (points, from, to) => { const l = g.createLinearGradient(x, y, x, y + h); l.addColorStop(0, from); l.addColorStop(1, to); g.fillStyle = l; g.beginPath(); points.forEach(p => g.lineTo(...p)); g.fill(); };
      shadowed(g, () => { g.fillStyle = '#dccfb0'; g.fillRect(x, y, w, h); });
      side([[x, y], [mid, y + h * .5], [x, y + h]], '#e9ddc3', '#dccdab');
      side([[x + w, y], [mid, y + h * .5], [x + w, y + h]], '#e9ddc3', '#dccdab');
      side([[x, y + h], [mid, y + h * .42], [x + w, y + h]], '#e6d9bd', '#d6c6a2');
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = .7;
      g.beginPath(); g.moveTo(x, y + h); g.lineTo(mid, y + h * .42); g.lineTo(x + w, y + h); g.stroke();
      shadowed(g, () => side([[x, y], [mid, tip], [x + w, y]], '#f0e6cf', '#e0d2b2'));
      wax(g, mid, tip - 3, 20);
      g.fillStyle = '#3b3019'; g.textAlign = 'center';
      g.font = `13px ${SERIF}`; g.fillText('A sealed note', mid, y + h - 26);
      g.font = `italic 11px ${SERIF}`; g.fillText('Opens ' + showDay(n.until), mid, y + h - 11);
      g.textAlign = 'left';
    });
    gap(8);
    return;
  }
  const w = Math.min(W, 400), x0 = (W - w) / 2, font = `14px ${HAND}`;
  const body = wrap(g, font, n.text, () => w - 36);
  if (n.from.trim()) body.push('', '— ' + n.from.trim());
  // One line at a time, so a long note can carry over to the next sheet.
  body.forEach((l, i) => {
    const first = i === 0, lastOne = i === body.length - 1, lh = l ? 21 : 7, top = first ? 13 : 0, end = lastOne ? 11 : 0;
    push(lh + top + end, (cx, y) => {
      g.fillStyle = '#f6edd2'; g.fillRect(cx + x0, y - .3, w, lh + top + end + .6);
      if (first) { g.fillStyle = tint('cloth'); g.globalAlpha = .32; g.fillRect(cx + W / 2 - 28, y - 7, 56, 15); g.globalAlpha = 1; }
      g.font = font; g.fillStyle = INK; g.fillText(l, cx + x0 + 18, y + top + lh * .72);
    });
  });
  gap(8);
}

// ---------- the book

export async function makePdf({ chapterId, paper = 'letter', cream = false, step, stopped = () => false }) {
  await Promise.all([`italic 20px ${SERIF}`, `20px ${SERIF}`, `20px ${HAND}`].map(f => document.fonts.load(f, 'Aa')));
  const [PW, PH] = PAPERS[paper], M = 50, W = PW - M * 2, H = PH - M - 62;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PW * K);
  canvas.height = Math.round(PH * K);
  const g = canvas.getContext('2d', { alpha: false });
  g.setTransform(K, 0, 0, K, 0, 0);
  g.imageSmoothingQuality = 'high';
  const pdf = new Pdf(PW, PH);
  let sheets = 0;
  const blank = () => { g.fillStyle = cream ? '#fbf8ef' : '#fff'; g.fillRect(0, 0, PW, PH); };
  const out = async numbered => {
    if (numbered) { g.font = `10px ${SERIF}`; g.fillStyle = SOFT; g.textAlign = 'center'; g.fillText(String(sheets), PW / 2, PH - 30); g.textAlign = 'left'; }
    pdf.page(await toJpeg(canvas, .9), canvas.width, canvas.height);
    sheets++;
    await new Promise(r => setTimeout(r));
  };

  const chapters = S.chapters.filter(c => !chapterId || c.id === chapterId).map(c => ({ c, pages: chapterPages(c.id).filter(p => !p.sample) })).filter(x => x.pages.length);
  const total = chapters.reduce((n, x) => n + x.pages.length, 0);
  let done = 0;

  if (!chapterId) { blank(); await cover(g, PW, PH); await out(false); }
  for (const { c, pages } of chapters) {
    blank();
    const leaf = g.createLinearGradient(PW / 2 - 32, 0, PW / 2 + 32, 20);
    [[0, 'f1'], [.5, 'f2'], [1, 'f1']].forEach(([at, name]) => leaf.addColorStop(at, tint(name)));
    emblem(g, PW / 2, PH * .385, 64, leaf, 3);
    g.textAlign = 'center';
    wrap(g, `36px ${SERIF}`, c.name, () => W * .8).forEach((l, i) => { g.font = `36px ${SERIF}`; g.fillStyle = INK; g.fillText(l, PW / 2, PH * .4 + 68 + i * 42); });
    g.textAlign = 'left';
    await out(false);
    for (const p of pages) {
      if (stopped()) return null;
      step?.(done++, total);
      // Shrink the photos a little, if that keeps the memory on one sheet.
      let list, sum, f = 1;
      for (; f >= .55; f -= .05) {
        list = pieces(g, p, W, f, W * .7);
        sum = list.reduce((n, x) => n + x.h, 0);
        if (sum <= H) break;
      }
      if (sum > H) list = pieces(g, p, W, .85, W * .7);
      blank();
      let y = M + (sum <= H ? (H - sum) * (p.layout === 'letter' ? .12 : .38) : 0), used = false;
      for (const piece of list) {
        if (y + piece.h > M + H + 1 && used) { await out(true); blank(); y = M; used = false; }
        if (piece.gap && !used) continue;
        if (piece.draw) {
          const tooTall = piece.h > H;
          if (tooTall) { g.save(); const s = H / piece.h; g.translate((PW - PW * s) / 2, M); g.scale(s, s); await piece.draw(M, 0); g.restore(); }
          else await piece.draw(M, y);
          used = true;
        }
        y += piece.h;
      }
      await out(true);
    }
  }
  step?.(total, total);
  canvas.width = 0;
  const name = chapterId ? chapters[0]?.c.name : S.book.title.trim() || 'Dear Days';
  return { blob: pdf.finish(name || 'Dear Days'), sheets, name: name || 'Dear Days' };
}

async function cover(g, PW, PH) {
  // The same linen as on the phone, woven large enough for paper.
  g.fillStyle = tint('cloth'); g.fillRect(0, 0, PW, PH);
  const cloth = document.createElement('canvas');
  cloth.width = cloth.height = 960;
  linen(cloth.getContext('2d'), 960);
  g.save(); g.setTransform(1.25, 0, 0, 1.25, 0, 0); g.fillStyle = g.createPattern(cloth, 'repeat'); g.fillRect(0, 0, PW * K, PH * K); g.restore();
  cloth.width = 0;
  const wash = (paint, stops) => { stops.forEach(([at, color]) => paint.addColorStop(at, color)); g.fillStyle = paint; g.fillRect(0, 0, PW, PH); };
  wash(g.createRadialGradient(PW * .24, PH * .04, 0, PW * .24, PH * .04, PH * .8), [[0, 'rgba(255,252,240,.2)'], [.75, 'rgba(255,252,240,0)']]);
  wash(g.createLinearGradient(0, 0, PW, PH), [[.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.24)']]);
  const s = PW / 100;
  wash(g.createLinearGradient(0, 0, 9 * s, 0), [[0, 'rgba(255,255,255,.1)'], [.2, 'rgba(255,255,255,0)'], [.5, 'rgba(0,0,0,.05)'], [.68, 'rgba(0,0,0,.4)'], [.74, 'rgba(0,0,0,.28)'], [.82, 'rgba(255,255,255,.18)'], [1, 'rgba(255,255,255,0)']]);

  const ph = S.book.photo, cx = (8 * s + PW) / 2, title = S.book.title.trim(), line = S.book.line.trim();
  const frame = (x, y, w, h) => { g.strokeStyle = foil(g, x, w); g.lineWidth = 2; g.strokeRect(x, y, w, h); };
  // Letters pressed into the cloth: a dark edge above, a light one below.
  const pressed = (text, y, paint) => {
    for (const [dy, color] of [[-.9, 'rgba(0,0,0,.45)'], [.9, 'rgba(255,255,255,.18)']]) { g.fillStyle = color; g.fillText(text, cx, y + dy); }
    g.fillStyle = paint; g.fillText(text, cx, y);
  };
  g.textAlign = 'center';
  const size = title.length > 34 ? 36 : title.length > 20 ? 44 : 54, big = `${size}px ${SERIF}`, small = `italic 21px ${SERIF}`;
  const lines = title ? wrap(g, big, title, () => PW * .72) : [], under = line ? wrap(g, small, line, () => PW * .7) : [];
  const words = lines.length * size * 1.14 + (under.length ? 14 + under.length * 28 : 0);
  let y, v, w = 0, h = 0;
  if (ph) { v = visible(ph); w = Math.min(PW * .62, PH * .5 * v.shape); h = w / v.shape; y = (PH - h - 62 - words) / 2; } else { h = 150; y = (PH - h - 26 - words) / 2; frame(8 * s + 34, 34, PW - 8 * s - 68, PH - 68); }
  if (ph) {
    const x = cx - w / 2;
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x - 3, y - 2, w + 6, h + 6);
    g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(x - 3, y - 4, w + 6, h + 6);
    await picture(g, ph, x, y, w, h);
    // The photo sits a little below the cloth, so its top and left edges fall in shade.
    for (const [a, b, c, d, ww, hh] of [[x, y, x, y + 10, w, 10], [x, y, x + 8, y, 8, h]]) { const l = g.createLinearGradient(a, b, c, d); l.addColorStop(0, 'rgba(0,0,0,.42)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(x, y, ww, hh); }
    frame(x - 15, y - 15, w + 30, h + 30);
    y += h + 62;
  } else {
    emblem(g, cx, y + h / 2 - .9, h, 'rgba(0,0,0,.4)', 2.6);
    emblem(g, cx, y + h / 2, h, foil(g, cx - h / 2, h), 2.6);
    y += h + 26;
  }
  for (const l of lines) { g.font = big; const tw = g.measureText(l).width; y += size * 1.14; pressed(l, y - size * .3, foil(g, cx - tw / 2, tw)); }
  if (under.length) y += 14;
  for (const l of under) { g.font = small; y += 28; pressed(l, y - 8, tint('f2')); }
  g.textAlign = 'left';
}
