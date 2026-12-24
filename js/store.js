// Everything is saved in this browser's own database on this device.
// Nothing here talks to the internet.

import { uid, today, validDay } from './util.js';

const NAME = 'dear-days';

export const COLORS = {
  pine: 'Pine', ink: 'Ink blue', madder: 'Madder red', plum: 'Plum',
  ochre: 'Ochre', clay: 'Rose clay', egg: 'Duck egg', coal: 'Charcoal',
};

export const LAYOUTS = {
  big: 'One big photo', strip: 'Photo strip', collage: 'Collage', prints: 'Snapshots', letter: 'Letter',
};

const CHAPTERS = [
  ['us', 'Us'], ['wedding', 'Our wedding'], ['baby', 'Our baby’s firsts'],
  ['dates', 'Date nights'], ['holidays', 'Holidays'], ['everyday', 'Everyday'],
];
const FIRSTS = [
  ['smile', 'First smile'], ['laugh', 'First laugh'], ['food', 'First solid food'], ['tooth', 'First tooth'],
  ['word', 'First word'], ['steps', 'First steps'], ['haircut', 'First haircut'], ['birthday', 'First birthday'],
];

export const S = { book: null, chapters: [], pages: new Map(), photos: new Map(), set: null };

// ---------- database plumbing

let opening = null;
function open() {
  return opening ||= new Promise((res, rej) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('kv');
      for (const s of ['chapters', 'pages', 'photos', 'full', 'thumb']) db.createObjectStore(s, { keyPath: 'id' });
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      res(db);
    };
    r.onerror = () => { opening = null; rej(r.error); };
  });
}

// iPhones sometimes drop the database connection while an app sleeps in the
// background, so a failed step reconnects and tries once more.
async function tx(stores, mode, work, again = true) {
  try {
    const db = await open();
    return await new Promise((res, rej) => {
      const t = db.transaction(stores, mode);
      let out;
      try { out = work(t); } catch (e) { t.abort(); rej(e); return; } // all of it or none of it
      t.oncomplete = () => res(out instanceof IDBRequest ? out.result : Array.isArray(out) ? out.map(q => q.result) : undefined);
      // When one step fails, every other step reports "aborted" too. Keep the real reason.
      let why = null;
      t.onerror = e => { if (e.target.error?.name !== 'AbortError') why ||= e.target.error; };
      t.onabort = () => rej(why || t.error || new Error('Saving was interrupted'));
    });
  } catch (e) {
    if (!again || e?.name === 'QuotaExceededError' || e?.name === 'DataCloneError') throw e;
    opening = null;
    return tx(stores, mode, work, false);
  }
}

const channel = 'BroadcastChannel' in window ? new BroadcastChannel(NAME) : null;
export const onOtherWindow = fn => { if (channel) channel.onmessage = fn; };
const shout = () => channel?.postMessage('changed');

// ---------- loading and first set-up

export async function load() {
  const [book, set, chapters, pages, photos] = await tx(['kv', 'chapters', 'pages', 'photos'], 'readonly', t => [
    t.objectStore('kv').get('book'), t.objectStore('kv').get('set'),
    t.objectStore('chapters').getAll(), t.objectStore('pages').getAll(), t.objectStore('photos').getAll(),
  ]);
  S.book = book || { title: '', line: '', color: 'pine', photo: null, touched: false };
  S.set = Object.assign({
    device: uid(), started: false, sign: '', lastBackup: '', changed: [], snooze: '', lastChapter: 'everyday', newestFirst: true, since: today(),
  }, set);
  S.chapters = chapters.sort((a, b) => a.order - b.order);
  S.pages = new Map(pages.map(p => [p.id, p]));
  S.photos = new Map(photos.map(p => [p.id, p]));
  if (!set) await putSet();
}

export async function start(withSample) {
  const chapters = CHAPTERS.map(([id, name], i) => ({ id, name, order: i, touched: false }));
  const pages = firstsPages('baby', id => 'first-' + id);
  if (withSample) pages.push({
    ...newPage('us'), id: 'sample-' + uid(), sample: true, layout: 'letter',
    title: 'A sample page',
    text: 'This page is only here to show you around.\n\nTap Edit to change the words, add photos or try another layout. When you have seen enough, tap the three dots and choose Delete this page.',
  });
  await tx(['chapters', 'pages'], 'readwrite', t => {
    chapters.forEach(c => t.objectStore('chapters').put(c));
    pages.forEach(p => t.objectStore('pages').put(p));
  });
  S.chapters = chapters;
  pages.forEach(p => S.pages.set(p.id, p));
  S.set.started = true;
  S.set.since = today();
  await putSet();
  navigator.storage?.persist?.().catch(() => {});
}

function firstsPages(chapter, idOf) {
  const list = [{ ...newPage(chapter), id: idOf('months'), layout: 'months', title: 'Month by month', first: 'Month by month', order: 0 }];
  FIRSTS.forEach(([key, title], i) => list.push({ ...newPage(chapter), id: idOf(key), title, first: title, order: i + 1 }));
  return list;
}

// ---------- pages

export function newPage(chapter) {
  return { id: uid(), chapter, order: nextOrder(chapter), layout: 'big', title: '', date: '', text: '', photos: [], notes: [], fav: false, made: Date.now() };
}

const nextOrder = ch => 1 + Math.max(0, ...[...S.pages.values()].filter(p => p.chapter === ch).map(p => p.order));

export const isShort = t => t.trim().length <= 90 && !t.trim().includes('\n'); // one line, so it sits centered under one big photo
export const isBlank = p => !p.photos.length && !p.text.trim() && !p.notes.length && !p.date &&
  (p.first ? p.title.trim() === p.first : !p.title.trim());

const shown = p => !p.deleted && !p.draft;
export const chapterPages = (ch, blanks = false) => [...S.pages.values()]
  .filter(p => p.chapter === ch && shown(p) && (blanks || !isBlank(p))).sort((a, b) => a.order - b.order);
export const allPages = () => S.chapters.flatMap(c => chapterPages(c.id));
export const drafts = () => [...S.pages.values()].filter(p => p.draft && !p.deleted && (p.photos.length || p.text.trim() || p.notes.length));
export const trashed = () => [...S.pages.values()].filter(p => p.deleted).sort((a, b) => b.deleted - a.deleted);
export const chapterOf = id => S.chapters.find(c => c.id === id) || S.chapters[0];

function markChanged(ids) {
  const set = new Set(S.set.changed);
  ids.forEach(i => set.add(i));
  S.set.changed = [...set];
}

export async function putPages(pages, { count = true } = {}) {
  pages.forEach(p => S.pages.set(p.id, p));
  if (count) markChanged(pages.filter(p => !p.draft && !p.sample).map(p => p.id));
  await tx(['pages', 'kv'], 'readwrite', t => {
    pages.forEach(p => t.objectStore('pages').put(p));
    t.objectStore('kv').put(S.set, 'set');
  });
  shout();
}
export const putPage = (p, o) => putPages([p], o);

export async function erasePages(ids) {
  ids.forEach(id => S.pages.delete(id));
  await tx(['pages'], 'readwrite', t => { ids.forEach(id => t.objectStore('pages').delete(id)); });
  shout();
}

// Everything on the timeline: pages with a date, plus dated month-by-month photos.
export function datedItems() {
  const out = [];
  for (const p of allPages()) {
    if (p.date) out.push({ page: p, date: p.date, title: p.title });
    if (p.layout === 'months') for (const ph of p.photos) if (ph.date && ph.date !== p.date) {
      out.push({ page: p, date: ph.date, title: monthName(ph.slot), only: ph });
    }
  }
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.page.made - b.page.made);
}
export const monthName = n => `${n} month${n === 1 ? '' : 's'}`;

// ---------- chapters, cover, settings

export async function putChapters(list) {
  S.chapters = list.sort((a, b) => a.order - b.order);
  await tx(['chapters'], 'readwrite', t => { list.forEach(c => t.objectStore('chapters').put(c)); });
  shout();
}

export async function addChapter(name, withFirsts) {
  const c = { id: uid(), name, order: 1 + Math.max(-1, ...S.chapters.map(x => x.order)), touched: true };
  await putChapters([...S.chapters, c]);
  if (withFirsts) await putPages(firstsPages(c.id, () => uid()), { count: false });
  return c;
}

export async function eraseChapter(id, moveTo) {
  const pages = [...S.pages.values()].filter(p => p.chapter === id);
  const blanks = pages.filter(p => isBlank(p) && !p.deleted);
  const keep = pages.filter(p => !blanks.includes(p));
  keep.forEach(p => { p.order = nextOrder(moveTo); p.chapter = moveTo; });
  await putPages(keep);
  await erasePages(blanks.map(p => p.id));
  S.chapters = S.chapters.filter(c => c.id !== id);
  await tx(['chapters'], 'readwrite', t => { t.objectStore('chapters').delete(id); });
  shout();
}

export async function putBook() {
  S.book.touched = true;
  await tx(['kv'], 'readwrite', t => { t.objectStore('kv').put(S.book, 'book'); });
  shout();
}
export const putSet = () => tx(['kv'], 'readwrite', t => { t.objectStore('kv').put(S.set, 'set'); });

// ---------- photos. The small facts live in memory; the pictures stay on disk.

export async function putPhotos(list) {
  await tx(['photos', 'full', 'thumb'], 'readwrite', t => {
    for (const { meta, full, thumb } of list) {
      t.objectStore('photos').put(meta);
      t.objectStore('full').put({ id: meta.id, data: full });
      t.objectStore('thumb').put({ id: meta.id, data: thumb });
    }
  });
  list.forEach(({ meta }) => S.photos.set(meta.id, meta));
}
export const readPhoto = async (id, store = 'full') => (await tx([store], 'readonly', t => t.objectStore(store).get(id)))?.data;

export function spaceUsed() {
  let photos = 0, n = 0;
  for (const m of S.photos.values()) { photos += m.size + m.small; n++; }
  return { photos, n };
}

const photoIds = p => p.photos.map(x => x.photo);

// Clears out old deleted pages and photos no page uses any more.
export async function tidy() {
  const now = Date.now(), day = 864e5;
  const old = [...S.pages.values()].filter(p => (p.deleted && now - p.deleted > 30 * day) ||
    (p.draft && !p.photos.length && !p.text.trim() && !p.notes.length && now - p.made > day)).map(p => p.id);
  if (old.length) await erasePages(old);
  const used = new Set([...S.pages.values()].flatMap(photoIds));
  if (S.book.photo) used.add(S.book.photo.photo);
  const loose = [...S.photos.values()].filter(m => !used.has(m.id) && now - (m.added || 0) > day).map(m => m.id);
  if (!loose.length) return;
  loose.forEach(id => S.photos.delete(id));
  await tx(['photos', 'full', 'thumb'], 'readwrite', t => {
    for (const s of ['photos', 'full', 'thumb']) loose.forEach(id => t.objectStore(s).delete(id));
  });
}

// ---------- sealed notes

export const isSealed = n => !!n.until && today() < n.until;
export const isWaiting = n => !!n.until && today() >= n.until && !n.opened;
export const canRead = n => !n.until || (!isSealed(n) && !!n.opened);
export const readyNotes = () => allPages().flatMap(p => p.notes.filter(isWaiting).map(note => ({ page: p, note })));

// ---------- backup reminder

export function backupDue() {
  const n = S.set.changed.filter(id => { const p = S.pages.get(id); return p && !p.deleted && !isBlank(p); }).length;
  if (!n || (S.set.snooze && today() < S.set.snooze)) return 0;
  const from = S.set.lastBackup || S.set.since;
  const days = Math.round((new Date(today()) - new Date(from)) / 864e5);
  return (n >= 8 && (days >= 2 || !S.set.lastBackup)) || days >= 21 ? n : 0;
}
export async function backedUp() {
  S.set.lastBackup = today();
  S.set.changed = [];
  S.set.snooze = '';
  await putSet();
}

// ---------- adding pages from a file, all in one step so it can't stop half way

export async function commitImport({ pages, chapters, book, set, gone }) {
  await tx(['pages', 'chapters', 'kv'], 'readwrite', t => {
    pages.forEach(p => t.objectStore('pages').put(p));
    chapters.forEach(c => t.objectStore('chapters').put(c));
    gone.chapters.forEach(id => t.objectStore('chapters').delete(id));
    gone.pages.forEach(id => t.objectStore('pages').delete(id));
    t.objectStore('kv').put(book, 'book');
    t.objectStore('kv').put(set, 'set');
  });
  await load();
  shout();
}

// Makes sure anything read from a file has the right shape.
const str = (v, max = 100000) => typeof v === 'string' ? v.slice(0, max) : '';
const num = (v, d = 0) => Number.isFinite(v) ? v : d;
const ident = v => /^[\w-]{1,60}$/.test(v) ? v : uid();
function cleanCrop(c) {
  if (!c || ![c.x, c.y, c.w, c.h].every(Number.isFinite) || c.w <= 0 || c.h <= 0) return null;
  const w = Math.min(1, c.w), hh = Math.min(1, c.h);
  return { x: Math.min(Math.max(0, c.x), 1 - w), y: Math.min(Math.max(0, c.y), 1 - hh), w, h: hh };
}
export const cleanPhoto = ph => ({
  id: ident(ph.id), photo: ident(ph.photo), caption: str(ph.caption, 2000), crop: cleanCrop(ph.crop),
  ...(ph.slot ? { slot: Math.min(12, Math.max(1, num(ph.slot, 1))) } : {}), ...(validDay(ph.date) ? { date: ph.date } : {}),
});
export function cleanPage(p, has) {
  return {
    id: ident(p.id), chapter: ident(p.chapter), order: num(p.order), layout: p.layout === 'months' || LAYOUTS[p.layout] ? p.layout : 'big',
    title: str(p.title, 500), date: validDay(p.date) || '', text: str(p.text), fav: !!p.fav, made: num(p.made, Date.now()),
    photos: (Array.isArray(p.photos) ? p.photos : []).map(cleanPhoto).filter(ph => has(ph.photo)),
    notes: (Array.isArray(p.notes) ? p.notes : []).map(n => ({
      id: ident(n.id), text: str(n.text), from: str(n.from, 200), until: validDay(n.until) || '', opened: num(n.opened) || 0, by: str(n.by, 60), made: num(n.made, Date.now()),
    })),
    ...(p.first ? { first: str(p.first, 200) } : {}), ...(p.src ? { src: ident(p.src) } : {}),
  };
}
