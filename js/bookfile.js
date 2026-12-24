// A book file is an ordinary .zip with a different ending: one text file with
// the pages, plus every photo as a normal JPEG. If this app is ever gone,
// renaming the file to .zip still gives the photos back.

import { S, readPhoto, putPhotos, commitImport, isBlank, isSealed, cleanPage, cleanPhoto, COLORS } from './store.js';
import { uid, crc32, today, validDay } from './util.js';

export const ENDING = '.deardays';
const KIND = 'dear-days-book';
const enc = new TextEncoder(), dec = new TextDecoder();

// Sealed notes are scrambled in the file so nobody reads one by accident.
// This is an envelope, not a safe: it keeps a surprise, not a secret.
const PAD = enc.encode('no peeking until the day');
const scramble = u8 => u8.map((b, i) => b ^ PAD[i % PAD.length]);
const seal = text => { let s = ''; scramble(enc.encode(text)).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
const unseal = code => dec.decode(scramble(Uint8Array.from(atob(code), c => c.charCodeAt(0))));

// ---------- writing

function zipHead(name, size, crc, at) {
  const n = enc.encode(name), local = at === undefined;
  const v = new DataView(new ArrayBuffer(local ? 30 : 46));
  let o = 0;
  const u16 = x => { v.setUint16(o, x, true); o += 2; }, u32 = x => { v.setUint32(o, x, true); o += 4; };
  u32(local ? 0x04034b50 : 0x02014b50);
  if (!local) u16(20);
  u16(20); u16(0x0800); u16(0); u16(0); u16(0x5c21); // names in UTF-8, stored as they are
  u32(crc); u32(size); u32(size); u16(n.length); u16(0);
  if (!local) { u16(0); u16(0); u16(0); u32(0); u32(at); }
  return [v.buffer, n];
}

export function gather(kind, chapterId) {
  const pages = [...S.pages.values()].filter(p => !p.deleted && !p.draft && !p.sample && !isBlank(p) && (!chapterId || p.chapter === chapterId))
    .sort((a, b) => a.order - b.order);
  const ids = new Set(pages.flatMap(p => p.photos.map(x => x.photo)));
  if (S.book.photo && !chapterId) ids.add(S.book.photo.photo);
  const photos = [...ids].map(id => S.photos.get(id)).filter(Boolean);
  const size = photos.reduce((n, m) => n + m.size + m.small + 300, 0) + 4000;
  const sealed = pages.reduce((n, p) => n + p.notes.filter(isSealed).length, 0);
  // Ready-made pages still waiting to be filled in, so a new phone gets the same ones.
  const blanks = chapterId ? [] : [...S.pages.values()].filter(p => p.first && !p.deleted && !p.draft && isBlank(p));
  return { kind, pages, blanks, photos, size, sealed, chapterId };
}

export function fileName(kind, chapterId) {
  const named = kind === 'backup' ? 'Dear Days backup' : chapterId ? S.chapters.find(c => c.id === chapterId).name : S.book.title.trim() || 'Dear Days book';
  return named.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 60) + ' ' + today();
}

export async function writeBook(pack, step, stopped = () => false) {
  const parts = [], index = [];
  let at = 0;
  const put = (name, blob, size, crc) => {
    const [head, n] = zipHead(name, size, crc);
    parts.push(head, n, blob);
    index.push([name, size, crc, at]);
    at += 30 + n.length + size;
  };
  const text = (name, s) => { const u = enc.encode(s); put(name, u, u.length, crc32(u)); };

  const photos = pack.photos.map(m => ({ ...m, file: `photos/${m.taken || 'no-date'}-${m.id}.jpg`, fileSmall: `small/${m.id}.jpg` }));
  const pages = pack.pages.map(p => {
    const { draft, sample, ...rest } = p;
    return {
      ...rest, fav: pack.kind === 'backup' && p.fav,
      // In a gift, dated envelopes arrive closed even if they were opened here.
      notes: p.notes.map(n => ({ ...n, opened: pack.kind === 'backup' ? n.opened : 0 }))
        .map(n => isSealed(n) || (n.until && !n.opened) ? { ...n, text: '', code: seal(n.text) } : n),
    };
  });
  text('READ ME.txt', 'This is a Dear Days book file.\r\n\r\nTo use it, open Dear Days, tap More, then Load a book file.\r\n\r\nIf Dear Days is ever gone, rename this file so it ends in .zip and open it on a computer. The photos folder holds every picture as a normal JPEG.\r\n');
  text('book.json', JSON.stringify({
    format: KIND, version: 1, kind: pack.kind, made: today(),
    book: pack.chapterId ? null : { title: S.book.title, line: S.book.line, color: S.book.color, photo: S.book.photo },
    chapters: S.chapters.filter(c => !pack.chapterId || c.id === pack.chapterId).map(({ id, name, order }) => ({ id, name, order })),
    sign: pack.kind === 'backup' ? S.set.sign : '', giver: pack.kind === 'backup' ? '' : S.set.sign,
    pages, photos, blanks: pack.blanks,
  }));
  for (let i = 0; i < photos.length; i++) {
    if (stopped()) return null;
    step?.(i, photos.length);
    const m = photos[i];
    for (const [store, file] of [['full', m.file], ['thumb', m.fileSmall]]) {
      const data = await readPhoto(m.id, store);
      if (!data) throw new Error('A photo could not be read');
      put(file, new Blob([data]), data.byteLength, store === 'full' ? m.crc : m.crcSmall ?? crc32(new Uint8Array(data)));
    }
  }
  const start = at;
  for (const [name, size, crc, pos] of index) { const [head, n] = zipHead(name, size, crc, pos); parts.push(head, n); at += 46 + n.length; }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, index.length, true);
  end.setUint16(10, index.length, true);
  end.setUint32(12, at - start, true);
  end.setUint32(16, start, true);
  parts.push(end.buffer);
  if (at > 4e9) throw new Error('This book is too big for one file. Save it one chapter at a time.');
  step?.(photos.length, photos.length);
  return new File(parts, fileName(pack.kind, pack.chapterId) + ENDING, { type: 'application/octet-stream' });
}

// ---------- reading

const NOT_OURS = 'That isn’t a Dear Days book file. Look for a file that ends in ' + ENDING + '.';
const BROKEN = 'This file didn’t arrive in one piece. Nothing was changed. Ask for it to be sent again, or load it from where it was first saved.';

export async function readBook(file) {
  const fail = why => { throw Object.assign(new Error(why), { plain: true }); };
  if (file.size < 22) fail(NOT_OURS);
  const first = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (first[0] !== 0x50 || first[1] !== 0x4b) fail(NOT_OURS);
  const tailAt = Math.max(0, file.size - 66000);
  const tail = new DataView(await file.slice(tailAt).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) fail(BROKEN);
  const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), from = tail.getUint32(e + 16, true);
  const dir = new DataView(await file.slice(from, from + size).arrayBuffer());
  const files = new Map();
  for (let i = 0, o = 0; i < n; i++) {
    if (o + 46 > dir.byteLength || dir.getUint32(o, true) !== 0x02014b50) fail(BROKEN);
    const len = dir.getUint16(o + 28, true);
    const name = dec.decode(new Uint8Array(dir.buffer, o + 46, len));
    files.set(name, { how: dir.getUint16(o + 10, true), crc: dir.getUint32(o + 16, true), size: dir.getUint32(o + 24, true), at: dir.getUint32(o + 42, true) });
    o += 46 + len + dir.getUint16(o + 30, true) + dir.getUint16(o + 32, true);
  }
  const read = async name => {
    const f = files.get(name);
    if (!f || f.how !== 0) fail(BROKEN);
    const head = new DataView(await file.slice(f.at, f.at + 30).arrayBuffer());
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) fail(BROKEN);
    const at = f.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    const data = await file.slice(at, at + f.size).arrayBuffer();
    if (data.byteLength !== f.size || crc32(new Uint8Array(data)) !== f.crc) fail(BROKEN);
    return data;
  };
  if (!files.has('book.json')) fail(NOT_OURS);
  let raw;
  try { raw = JSON.parse(dec.decode(await read('book.json'))); } catch (err) { if (err.plain) throw err; fail(BROKEN); }
  if (raw?.format !== KIND || !Array.isArray(raw.pages) || !Array.isArray(raw.photos)) fail(NOT_OURS);
  if (raw.version > 1) fail('This book was made with a newer Dear Days. Close the app, open it again with internet on, then try once more.');

  const photos = new Map(raw.photos.filter(m => /^[\w-]{1,60}$/.test(m.id) && files.has(m.file)).map(m => [m.id, m]));
  const has = id => photos.has(id) || S.photos.has(id);
  const pages = raw.pages.map(p => cleanPage({
    ...p, notes: (p.notes || []).map(x => { try { return x.code ? { ...x, text: unseal(x.code) } : x; } catch { return x; } }),
  }, has)).filter(p => !isBlank(p));
  const b = raw.book;
  return {
    blanks: Array.isArray(raw.blanks) ? raw.blanks.map(p => cleanPage(p, has)).filter(p => p.first && isBlank(p)) : null,
    kind: raw.kind === 'backup' ? 'backup' : 'book', made: validDay(raw.made), pages, photos, read,
    chapters: (raw.chapters || []).filter(c => c && c.id && typeof c.name === 'string').map((c, i) => ({ id: String(c.id).slice(0, 60), name: c.name.slice(0, 80), order: Number.isFinite(c.order) ? c.order : i })),
    sign: typeof raw.sign === 'string' ? raw.sign.slice(0, 200) : '', giver: typeof raw.giver === 'string' ? raw.giver.trim().slice(0, 60) : '',
    book: b && {
      title: String(b.title || '').slice(0, 200), line: String(b.line || '').slice(0, 200), color: COLORS[b.color] ? b.color : 'pine',
      photo: b.photo && has(b.photo.photo) ? cleanPhoto(b.photo) : null,
    },
  };
}

// ---------- working out what is new, without touching anything

const crops = c => c ? [c.x, c.y, c.w, c.h].map(n => n.toFixed(4)) : 0;
const words = p => JSON.stringify([p.layout, p.title.trim(), p.date, p.text.trim(),
  p.photos.map(x => [x.photo, x.caption.trim(), crops(x.crop), x.slot || 0, x.date || ''])]);

export function plan(data) {
  const add = [], fill = [], differ = [], notes = [];
  let same = 0;
  const mine = [...S.pages.values()].filter(p => !p.draft);
  for (const p of data.pages) {
    const twins = mine.filter(m => !m.deleted && (m.id === p.id || m.src === p.id));
    const exact = twins.find(m => words(m) === words(p));
    const home = exact || twins[0];
    if (home && !isBlank(home)) {
      if (exact) same++; else differ.push(p);
      const fresh = p.notes.filter(n => !twins.some(t => t.notes.some(x => x.id === n.id)));
      if (fresh.length) notes.push({ page: home, fresh, differ: !exact });
    } else if (home) fill.push(p);
    else add.push(p);
  }
  const untouched = !S.book.touched && !S.book.title;
  // "clean" means nothing here is hers yet, so the file's chapters can be taken as they are.
  const clean = !!data.book && data.chapters.length > 0 && !S.chapters.some(c => c.touched) && !mine.some(p => !p.deleted && !p.sample && !isBlank(p));
  const newChapters = data.chapters.filter(c => !S.chapters.some(x => x.id === c.id) && (clean || data.pages.some(p => p.chapter === c.id)));
  return { clean, add, fill, differ, notes, same, newChapters, coverIsFree: untouched && !!data.book, hasCover: !!data.book && !!(data.book.title || data.book.photo) };
}

// ---------- adding. Photos first, then every page in one step at the very end.

export async function addBook(data, todo, { copies = false, cover = false, step, stopped = () => false } = {}) {
  const incoming = [...todo.add, ...todo.fill, ...(copies ? todo.differ : [])];
  const useCover = data.book && (cover || todo.coverIsFree);
  const need = new Set(incoming.flatMap(p => p.photos.map(x => x.photo)));
  if (useCover && data.book.photo) need.add(data.book.photo.photo);
  const list = [...need].filter(id => !S.photos.has(id) && data.photos.has(id));
  for (let i = 0; i < list.length; i++) {
    if (stopped()) return null;
    step?.(i, list.length);
    const m = data.photos.get(list[i]);
    const full = await data.read(m.file), thumb = await data.read(m.fileSmall);
    await putPhotos([{
      meta: { id: m.id, w: Math.max(1, +m.w || 1), h: Math.max(1, +m.h || 1), size: full.byteLength, small: thumb.byteLength, crc: crc32(new Uint8Array(full)), crcSmall: crc32(new Uint8Array(thumb)), taken: validDay(m.taken) || '', added: Date.now() },
      full, thumb,
    }]);
  }
  step?.(list.length, list.length);

  const { clean } = todo, theirs = id => data.chapters.find(x => x.id === id);
  const chapters = S.chapters.filter(c => !clean || theirs(c.id)).map(c => clean ? { ...c, name: theirs(c.id).name, order: theirs(c.id).order } : c);
  const last = Math.max(-1, ...chapters.map(c => c.order));
  todo.newChapters.forEach((c, i) => chapters.push({ ...c, order: clean ? c.order : last + 1 + i, touched: true }));
  const known = new Set(chapters.map(c => c.id));

  const own = new Set([...S.pages.values()].filter(p => !p.deleted && !p.draft && !p.sample && !isBlank(p)).map(p => p.chapter));
  const top = {};
  for (const p of S.pages.values()) top[p.chapter] = Math.max(top[p.chapter] ?? 0, p.order);
  const pages = incoming.map(p => {
    const now = S.pages.get(p.id);
    const slot = todo.fill.includes(p) && now ? now : null;
    const out = { ...p, chapter: known.has(p.chapter) ? p.chapter : chapters[0].id };
    if (slot) { out.chapter = slot.chapter; out.order = own.size ? slot.order : p.order; }
    else {
      if (now) { out.src = p.id; out.id = uid(); }        // never lands on top of a page that is already here
      if (own.has(out.chapter)) out.order = top[out.chapter] = (top[out.chapter] ?? 0) + 1;
    }
    return out;
  });
  for (const { page, fresh: extra, differ } of todo.notes) if (!(copies && differ)) pages.push({ ...page, notes: [...page.notes, ...extra] });

  const gone = { chapters: S.chapters.filter(c => !chapters.some(x => x.id === c.id)).map(c => c.id), pages: [] };
  if (clean && data.blanks) {
    const waiting = new Set(data.blanks.map(p => p.id)), filled = new Set(pages.map(p => p.id));
    gone.pages = [...S.pages.values()].filter(p => p.first && isBlank(p) && !waiting.has(p.id) && !filled.has(p.id)).map(p => p.id);
    pages.push(...data.blanks.filter(p => known.has(p.chapter) && !filled.has(p.id)));
  }

  const wasEmpty = own.size === 0;
  const book = useCover ? { ...S.book, ...data.book, touched: S.book.touched || !!(data.book.title || data.book.photo) } : S.book;
  const set = { ...S.set, sign: S.set.sign || data.sign };
  // On a new phone the file itself is still around, so don't nag straight away.
  if (wasEmpty) { set.since = today(); set.changed = []; if (data.kind === 'backup') set.lastBackup = data.made || ''; }
  else set.changed = [...new Set([...set.changed, ...pages.map(p => p.id)])];
  await commitImport({ pages, chapters: chapters.sort((a, b) => a.order - b.order), book, set, gone });
  return { pages: incoming.length, notes: todo.notes.reduce((n, x) => n + x.fresh.length, 0) };
}
