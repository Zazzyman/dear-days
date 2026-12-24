// The reading screens: home, chapters, pages, timeline, on this day, find.

import { S, COLORS, LAYOUTS, chapterPages, allPages, chapterOf, datedItems, drafts, readyNotes, isBlank, isSealed, isWaiting, backupDue,
  putPage, putPages, putBook, putSet, putChapters, addChapter, eraseChapter, newPage, erasePages } from './store.js';
import { h, icon, uid, today, showDay, shiftDay, count, sheet, menu, ask, toast, field, sortable, still } from './util.js';
import { frame, visible, takeInAll, pickPhotos } from './photos.js';
import { coverEl, pageEl, lightbox, deletePage, paintCloth } from './render.js';
import { openBook, playTurn, dragTurn } from './scenes.js';
import { noteSheet, slotTap, cropTool, quickAdd, quickSheet, progress, report } from './editor.js';
import { play, slidesFor } from './slideshow.js';
import { pdfSheet, sendSheet, backupSheet } from './keep.js';

export let trail = null; // the list a page was opened from, so swiping follows it
const openFrom = (ids, label, back) => { trail = { ids, label, back }; };

// Opens the book at its first page, with the cover swinging open on the way.
export function openCover(go, scene) {
  const pages = allPages();
  if (!pages.length) return go('#/cover');
  openFrom(pages.map(p => p.id), 'The whole book', '#/');
  return openBook({ go, hash: '#/page/' + pages[0].id, page: pageEl(pages[0], { mode: 'slide' }), ...scene });
}

const cardWords = p => p.notes.some(n => isSealed(n) || isWaiting(n)) ? 'Holds a sealed note' : p.notes[0]?.text || '';

function card(p, ids, label, back) {
  const ph = p.photos[0], blank = isBlank(p);
  if (blank) return h('a.card.blank', { href: '#/page/' + p.id, onclick: () => openFrom(ids, label, back) }, h('strong', null, p.title.trim() || 'Blank page'));
  return h('a.card', { href: '#/page/' + p.id, onclick: () => openFrom(ids, label, back) },
    ph ? h('div.card-photo', { class: p.photos.length > 1 ? 'stacked' : '' }, frame(ph, { shape: 1, kind: 'thumb' }))
      : h('div.card-photo.card-words', null, h('span', null, (p.text || cardWords(p)).slice(0, 110))),
    h('div.card-foot', null,
      h('strong', null, p.title.trim() || (p.text.trim() && ph ? p.text.trim().slice(0, 46) : '') || (p.date ? '' : 'Untitled')),
      p.date && h('span', null, showDay(p.date, 'short'))),
    p.fav && icon('heart', 'fav'));
}

// ---------- home

export function homeView(go) {
  const pages = allPages(), cards = [];
  const draft = drafts()[0];
  if (draft) cards.push(['edit', 'You started a page and did not finish it.', 'Finish it', () => draft.quick ? quickSheet(draft) : go('#/edit/' + draft.id)]);
  const ready = readyNotes()[0];
  if (ready) cards.push(['note', 'A sealed note can be opened now.', 'See it', () => { openFrom([ready.page.id], '', '#/'); go('#/page/' + ready.page.id); }]);
  const past = onDay(today().slice(5));
  if (past.length) {
    const years = new Set(past.map(i => +today().slice(0, 4) - +i.date.slice(0, 4)));
    cards.push(['time', years.size > 1 ? 'You have memories from this day in past years.' : `You have a memory from this day, ${count([...years][0], 'year')} ago.`, 'Look back', () => go('#/day')]);
  }
  const due = backupDue();
  if (due && cards.length < 2) cards.push(['safe', `${count(due, 'page')} ${due === 1 ? 'is' : 'are'} not backed up yet. Phones can erase saved website data, so a copy is worth keeping.`, 'Back up', backupSheet, async () => { S.set.snooze = shiftDay(today(), 5); await putSet(); dispatchEvent(new Event('refresh')); }]);

  const cover = h('button.cover-btn', { 'aria-label': 'Open the book', onclick: () => openCover(go, { from: cover.firstElementChild.getBoundingClientRect() }) }, coverEl({ hint: true }));

  return h('section.home', null,
    cover,
    h('div.under-cover', null,
      h('button.btn', { onclick: () => go('#/cover') }, icon('edit'), 'Cover'),
      h('button.btn', { onclick: () => playSheet(), disabled: !pages.length }, icon('play'), 'Slideshow')),
    cards.slice(0, 2).map(([ic, text, label, run, later]) => h('div.notice', null, icon(ic), h('p', null, text),
      h('div.notice-acts', null, later && h('button.quiet', { onclick: later }, 'Later'), h('button.btn.small', { onclick: run }, label)))),
    h('div.head-row', null, h('h2.section', null, 'Chapters'), h('button.quiet', { onclick: () => go('#/chapters') }, 'Arrange')),
    h('nav.chapters', { 'aria-label': 'Chapters' }, S.chapters.map(c => {
      const list = chapterPages(c.id), few = [...list].reverse().flatMap(p => p.photos.slice(0, 1)).slice(0, 3).reverse();
      return h('a.chapter-row', { href: '#/chapter/' + c.id },
        h('span.ch-name', null, c.name),
        h('span.ch-count', null, list.length ? count(list.length, 'page') : 'Empty'),
        h('span.fan', null, few.length ? few.map(ph => h('span.ch-photo', null, frame(ph, { shape: 1, kind: 'thumb' }))) : h('span.ch-photo.none')));
    })));
}

function playSheet() {
  const favs = allPages().filter(p => p.fav).length;
  menu('Play a slideshow', [
    ['book', 'The whole book', () => play(slidesFor())],
    favs && ['heart', 'Favorites', () => play(slidesFor({ favs: true }))],
    ...S.chapters.filter(c => chapterPages(c.id).length).map(c => ['play', c.name, () => play(slidesFor({ chapterId: c.id }))]),
  ]);
}

// ---------- cover

export function coverView(go) {
  const b = S.book, stage = h('div.cover-stage');
  let timer;
  const save = () => { clearTimeout(timer); timer = setTimeout(putBook, 300); };
  const paint = () => { stage.replaceChildren(coverEl({ hint: true })); };
  const title = h('input', { type: 'text', value: b.title, maxlength: '80', autocomplete: 'off', enterkeyhint: 'done', placeholder: 'What is your book called?', oninput: () => { b.title = title.value; paint(); save(); } });
  const line = h('input', { type: 'text', value: b.line, maxlength: '80', autocomplete: 'off', enterkeyhint: 'done', placeholder: 'A smaller line, if you like', oninput: () => { b.line = line.value; paint(); save(); } });
  const pick = async () => {
    const [file] = await pickPhotos(false);
    if (!file) return;
    const p = progress('Adding the photo', false);
    const result = await takeInAll([file], { each: async ({ meta }) => { b.photo = { id: uid(), photo: meta.id, caption: '', crop: null }; await putBook(); } });
    p.close(); paint(); acts(); await report(result);
  };
  const row = h('div.pair');
  const acts = () => row.replaceChildren(
    h('button.btn', { onclick: pick }, icon('image'), b.photo ? 'Change' : 'Add a photo'),
    b.photo ? h('button.btn', { onclick: async () => { const next = await cropTool(b.photo); if (next) { Object.assign(b.photo, next); paint(); save(); } } }, icon('crop'), 'Crop') : '',
    b.photo ? h('button.btn', { onclick: () => { b.photo = null; paint(); acts(); save(); } }, 'No photo') : '');
  const swatches = h('div.swatches', { role: 'radiogroup', 'aria-label': 'Cover color' }, Object.entries(COLORS).map(([key, name]) =>
    h('button.swatch', { role: 'radio', 'aria-checked': String(b.color === key), 'aria-label': name, data: { color: key }, onclick: e => {
      b.color = key; paintCloth(); save();
      swatches.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x === e.currentTarget)));
    } })));
  paint(); acts();
  const root = h('section.edit', null, stage, field('Title', title), field('Second line', line), row,
    h('div.field', null, h('span.label', null, 'Color'), swatches),
    h('div.dock.solo', null, h('button.btn.primary', { onclick: async () => { await root.leave(); go('#/', true); } }, icon('check'), 'Done')));
  root.leave = async () => { clearTimeout(timer); if (b.title || b.line || b.photo || b.color !== 'pine' || b.touched) await putBook(); };
  return root;
}

// ---------- chapters

export function chapterView(id, go) {
  const c = S.chapters.find(x => x.id === id);
  if (!c) { go('#/', true); return h('div'); }
  const pages = chapterPages(id, true), filled = pages.filter(p => !isBlank(p)), ids = pages.map(p => p.id);
  const addPage = () => sheet('Add to ' + c.name, close => h('div.menu', null, [
    ['image', 'Photos', 'Quick add: pick photos, write a line', () => quickAdd(id)],
    ['size', 'A page', 'Choose a layout and take your time', () => create('big')],
    ['edit', 'A letter', 'Just words, or words with a photo', () => create('letter')],
  ].map(([ic, name, sub, run]) => h('button.menu-row', { onclick: () => { close(); run(); } }, icon(ic), h('span', null, name, h('small', null, sub))))));
  const create = async layout => { const p = { ...newPage(id), layout, draft: true }; await putPage(p, { count: false }); go('#/edit/' + p.id); };
  const more = () => menu(c.name, [
    ['edit', 'Rename this chapter', () => renameChapter(c)],
    pages.length > 1 && ['grip', 'Change the page order', () => go('#/order/' + id)],
    filled.length && ['print', 'Save this chapter as a PDF', () => pdfSheet(id)],
    filled.length && ['share', 'Send this chapter as a file', () => sendSheet(id)],
    S.chapters.length > 1 && ['trash', 'Delete this chapter', () => removeChapter(c, filled.length, go), 'danger-text'],
  ]);
  return h('section.chapter', null,
    h('h1.screen-title', null, c.name),
    pages.length ? h('div.cards', null, pages.map(p => card(p, ids, c.name, '#/chapter/' + id)))
      : h('div.empty', null, h('p', null, 'Nothing here yet.'), h('button.btn.primary', { onclick: addPage }, icon('plus'), 'Add the first page')),
    h('div.dock', null,
      h('button.round', { 'aria-label': 'Back to the book', onclick: () => go('#/') }, icon('back')),
      h('button.round', { 'aria-label': 'Play this chapter', disabled: !filled.length, onclick: () => play(slidesFor({ chapterId: id })) }, icon('play')),
      h('button.round', { 'aria-label': 'More for this chapter', onclick: more }, icon('more')),
      h('button.btn.primary', { onclick: addPage }, icon('plus'), 'Add a page')));
}

function renameChapter(c) {
  const input = h('input', { type: 'text', value: c.name, maxlength: '60', autocomplete: 'off', enterkeyhint: 'done', autofocus: true });
  sheet('Rename this chapter', close => {
    const save = async () => { if (!input.value.trim()) return; c.name = input.value.trim(); c.touched = true; await putChapters(S.chapters); close(); dispatchEvent(new Event('refresh')); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
    return [field('Name', input), h('div.stack', null, h('button.btn.primary', { onclick: save }, 'Save'))];
  });
}

async function removeChapter(c, n, go) {
  const others = S.chapters.filter(x => x !== c);
  if (!n) {
    if (await ask(`Delete “${c.name}”?`, 'Only the empty chapter goes. No memories are in it.', 'Delete', { danger: true, no: 'Keep it' })) { await eraseChapter(c.id, others[0].id); go('#/', true); }
    return;
  }
  const to = h('select', null, others.map(x => h('option', { value: x.id }, x.name)));
  sheet(`Delete “${c.name}”?`, close => [
    h('p.sheet-text', null, `Its ${count(n, 'page')} will move to another chapter, so nothing is lost.`),
    field('Move them to', to),
    h('div.stack', null, h('button.btn.primary.danger', { onclick: async () => { await eraseChapter(c.id, to.value); close(); go('#/chapter/' + to.value, true); } }, 'Move pages and delete'),
      h('button.btn', { onclick: close }, 'Keep it'))]);
}

export function chaptersView(go) {
  const list = h('div.sort-list', null, S.chapters.map(c => h('div.sort-row', { data: { id: c.id } },
    h('button.grip', { 'aria-label': `Drag to move ${c.name}` }, icon('grip')), h('span', null, c.name),
    h('button.round.flat', { 'aria-label': `Rename ${c.name}`, onclick: () => renameChapter(c) }, icon('edit')))));
  sortable(list, '.sort-row', rows => putChapters(rows.map((r, i) => Object.assign(S.chapters.find(c => c.id === r.dataset.id), { order: i, touched: true }))));
  const add = () => {
    const input = h('input', { type: 'text', maxlength: '60', autocomplete: 'off', enterkeyhint: 'done', autofocus: true, placeholder: 'What is it called?' }), firsts = h('input', { type: 'checkbox', role: 'switch' });
    sheet('New chapter', close => [field('Name', input), h('label.switch', null, h('span', null, 'Fill it with blank baby’s firsts pages'), firsts),
      h('div.stack', null, h('button.btn.primary', { onclick: async () => { if (!input.value.trim()) return input.focus(); await addChapter(input.value.trim(), firsts.checked); close(); dispatchEvent(new Event('refresh')); } }, 'Add chapter'))]);
  };
  return h('section', null, h('h1.screen-title', null, 'Arrange chapters'), h('p.hint', null, 'Drag the dots to change the order. Tap the pencil to rename.'), list,
    h('div.dock', null, h('button.round', { 'aria-label': 'Back to the book', onclick: () => go('#/') }, icon('back')), h('button.btn.primary', { onclick: add }, icon('plus'), 'Add a chapter')));
}

export function orderView(id, go) {
  const c = chapterOf(id), pages = chapterPages(id, true);
  const list = h('div.sort-list', null, pages.map(p => h('div.sort-row', { data: { id: p.id } },
    h('button.grip', { 'aria-label': `Drag to move ${p.title || 'this page'}` }, icon('grip')),
    p.photos[0] && h('span.ch-photo', null, frame(p.photos[0], { shape: 1, kind: 'thumb' })),
    h('span', null, p.title.trim() || p.text.trim().slice(0, 40) || 'Untitled', p.date && h('small', null, showDay(p.date, 'short'))))));
  const save = ids => putPages(ids.map((x, i) => Object.assign(S.pages.get(x), { order: i })), { count: false });
  sortable(list, '.sort-row', rows => save(rows.map(r => r.dataset.id)));
  return h('section', null, h('h1.screen-title', null, 'Page order'), h('p.hint', null, 'Drag the dots to move a page.'), list,
    h('div.dock', null, h('button.round', { 'aria-label': 'Back to ' + c.name, onclick: () => go('#/chapter/' + id) }, icon('back')),
      h('button.btn', { onclick: async () => {
        // Pages without a date keep their place at the end.
        const sorted = [...chapterPages(id, true)].sort((a, b) => (a.date || '9999') < (b.date || '9999') ? -1 : (a.date || '9999') > (b.date || '9999') ? 1 : 0);
        await save(sorted.map(p => p.id));
        dispatchEvent(new Event('refresh'));
        toast('Pages are in date order.');
      } }, icon('cal'), 'Put in date order')));
}

// ---------- reading one page

let turned = null; // the turn under way while one page gives way to the next
export function pageView(id, go) {
  const p = S.pages.get(id);
  if (!p || p.deleted) { go('#/', true); return h('div'); }
  if (!trail?.ids.includes(id)) trail = { ids: chapterPages(p.chapter, true).map(x => x.id), label: '', back: '#/chapter/' + p.chapter };
  const ids = trail.ids.filter(x => S.pages.has(x) && !S.pages.get(x).deleted), at = ids.indexOf(id), back = trail.back;
  const refresh = () => dispatchEvent(new Event('refresh'));

  const paperOf = q => pageEl(q, {
    onphoto: ph => lightbox(q.photos, q.photos.indexOf(ph)),
    onslot: (slot, ph) => slotTap(q, slot, ph, async () => { await putPage(q); refresh(); }),
  });
  // The papers on either side are made ahead of time, so a turn never waits for a photo.
  const ready = new Map();
  const near = d => {
    const n = ids[at + d];
    if (n && !ready.has(d)) { const el = paperOf(S.pages.get(n)); el.classList.add('still'); ready.set(d, el); }
    return ready.get(d) || null;
  };
  const step = (d, angle) => {
    const n = ids[at + d];
    if (!n) return false;
    if (!still()) turned = { id: n, d, old: paper, y: scrollY, angle, paper: near(d) };
    go('#/page/' + n, true);
    return true;
  };
  const turn = turned?.id === id ? turned : null;
  turned = null;
  const paper = turn?.paper || paperOf(p);
  if (turn) { paper.classList.remove('beneath', 'turning'); paper.removeAttribute('style'); }
  const box = h('div.turn-box', null, paper);
  if (turn) playTurn(box, paper, turn);
  setTimeout(() => { if (box.isConnected) { near(1); near(-1); } }, 900);
  if (p.first && !p.stamped && paper.querySelector('.medal')) {
    // The first time a "first" is filled in, its gold seal is pressed onto the page.
    paper.querySelector('.medal').classList.add('press');
    p.stamped = true;
    putPage(p, { count: false }).catch(() => {});
  }

  const favBtn = h('button.round', { 'aria-pressed': String(p.fav), 'aria-label': 'Favorite', class: p.fav ? 'is-fav' : '', onclick: async () => {
    p.fav = !p.fav;
    favBtn.classList.toggle('is-fav', p.fav);
    favBtn.setAttribute('aria-pressed', String(p.fav));
    await putPage(p, { count: false });
  } }, icon('heart'));
  const more = () => menu(p.title.trim() || 'This page', [
    ['play', 'Play from here', () => play(slidesFor({ chapterId: p.chapter, from: id }))],
    ['book', 'Move to another chapter', () => menu('Move to', S.chapters.filter(c => c.id !== p.chapter).map(c => ['book', c.name, async () => {
      p.chapter = c.id; p.order = 1 + Math.max(0, ...chapterPages(c.id, true).filter(x => x !== p).map(x => x.order));
      await putPage(p); trail = null; refresh(); toast('Moved to ' + c.name + '.');
    }]))],
    ['trash', 'Delete this page', () => deletePage(p, () => go(back, true)), 'danger-text'],
  ]);
  const root = h('section.reader', { data: { page: id } },
    h('p.crumb', null, h('span', null, trail.label || chapterOf(p.chapter).name), h('span', null, `${at + 1} of ${ids.length}`)),
    box,
    ids.length > 1 && h('div.turners', null,
      h('button.quiet', { disabled: at === 0, onclick: () => step(-1) }, icon('back'), 'Previous'),
      h('button.quiet', { disabled: at === ids.length - 1, onclick: () => step(1) }, 'Next', icon('next'))),
    h('div.dock', null,
      h('button.round', { 'aria-label': 'Back', onclick: () => go(back) }, icon('back')),
      favBtn,
      h('button.round', { 'aria-label': 'Write a note on this page', onclick: () => noteSheet(p) }, icon('note')),
      h('button.round', { 'aria-label': 'More for this page', onclick: more }, icon('more')),
      h('button.btn.primary', { onclick: () => go('#/edit/' + id) }, icon('edit'), isBlank(p) ? 'Fill it in' : 'Edit')));
  dragTurn(root, paper, near, step);
  root.keys = e => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); };
  return root;
}

// ---------- timeline

const seg = (on, go) => h('div.seg', { role: 'tablist' },
  h('button', { role: 'tab', 'aria-selected': String(on === 'all'), onclick: () => go('#/timeline', true) }, 'Everything'),
  h('button', { role: 'tab', 'aria-selected': String(on === 'day'), onclick: () => go('#/day', true) }, 'On this day'));

export function timelineView(go) {
  const items = datedItems();
  const undated = allPages().filter(p => !p.date && !(p.layout === 'months'));
  if (S.set.newestFirst) items.reverse();
  const ids = [...new Set(items.map(i => i.page.id))];
  const years = [...new Set(items.map(i => i.date.slice(0, 4)))];
  const list = h('div.timeline');
  let year = '', month = '';
  for (const it of items) {
    if (it.date.slice(0, 4) !== year) { year = it.date.slice(0, 4); month = ''; list.append(h('h2.tl-year', { id: 'y' + year }, year)); }
    if (it.date.slice(0, 7) !== month) { month = it.date.slice(0, 7); list.append(h('h3.tl-month', null, showDay(it.date, 'month'))); }
    list.append(timeRow(it, ids, 'Timeline', '#/timeline'));
  }
  if (undated.length) {
    list.append(h('h2.tl-year', null, 'No date yet'));
    undated.forEach(p => list.append(timeRow({ page: p, title: p.title }, undated.map(x => x.id), 'No date yet', '#/timeline')));
  }
  return h('section.has-tabs', null, h('h1.screen-title', null, 'Timeline'),
    h('div.head-row', null, seg('all', go), items.length > 1 && h('button.quiet', { onclick: async () => { S.set.newestFirst = !S.set.newestFirst; await putSet(); dispatchEvent(new Event('refresh')); } }, S.set.newestFirst ? 'Newest first' : 'Oldest first')),
    items.length || undated.length ? list : h('div.empty', null, h('p', null, 'Pages show up here once they have a date.')),
    years.length > 1 && h('div.years.chips.scroll', { 'aria-label': 'Jump to a year' }, years.map(y => h('button.chip', { onclick: () => document.getElementById('y' + y).scrollIntoView({ behavior: 'smooth', block: 'start' }) }, y))));
}

function timeRow(it, ids, label, back) {
  const p = it.page, pics = it.only ? [it.only] : p.photos.slice(0, 3);
  const words = p.text.trim() || cardWords(p);
  return h('a.tl-row', { href: '#/page/' + p.id, onclick: () => openFrom(ids, label, back) },
    h('span.tl-day', null, it.date ? String(+it.date.slice(8)) : ''),
    h('span.tl-body', null,
      (it.title?.trim() || (!words && !pics.length)) && h('strong', null, it.title?.trim() || 'Untitled'),
      !it.only && words && h('span.tl-words', null, words.slice(0, 120)),
      pics.length > 0 && h('span.tl-pics', { class: 'n' + pics.length }, pics.map(ph => frame(ph, { shape: pics.length > 1 ? 1 : 1.5, kind: 'thumb' })), !it.only && p.photos.length > 3 && h('span.more-n', null, '+' + (p.photos.length - 3)))));
}

export function onDay(md, year = +today().slice(0, 4)) {
  // In years without a February 29, those memories show on the 28th.
  const leapless = md === '02-28' && new Date(year, 1, 29).getMonth() !== 1;
  return datedItems().filter(i => +i.date.slice(0, 4) < year && (i.date.slice(5) === md || (leapless && i.date.slice(5) === '02-29'))).reverse();
}

export function dayView(md, go) {
  const now = today(), day = /^\d\d-\d\d$/.test(md || '') ? md : now.slice(5);
  const items = onDay(day), ids = items.map(i => i.page.id);
  const others = [...new Set(datedItems().filter(i => i.date.slice(0, 4) < now.slice(0, 4)).map(i => i.date.slice(5)))].sort();
  const before = [...others].reverse().find(d => d < day) ?? others.filter(d => d > day).pop();
  const after = others.find(d => d > day) ?? others.find(d => d < day);
  const name = d => showDay('2024-' + d, 'monthDay');
  return h('section.has-tabs', null, h('h1.screen-title', null, day === now.slice(5) ? 'On this day' : name(day)),
    h('div.head-row', null, seg('day', go), day !== now.slice(5) && h('button.quiet', { onclick: () => go('#/day', true) }, 'Today')),
    day === now.slice(5) && h('p.day-name', null, name(day)),
    items.length ? h('div.timeline', null, items.map(it => {
      const years = +now.slice(0, 4) - +it.date.slice(0, 4);
      return [h('h2.tl-year', null, `${count(years, 'year')} ago`), h('p.tl-full', null, showDay(it.date)), timeRow(it, ids, 'On this day', '#/day' + (md ? '/' + md : ''))];
    })) : h('div.empty', null, h('p', null, `Nothing from ${name(day)} in past years${allPages().length ? ' yet' : ''}.`)),
    (before || after) && h('div.pair', null,
      before ? h('button.btn', { onclick: () => go('#/day/' + before, true) }, icon('back'), name(before)) : h('span'),
      after && after !== before ? h('button.btn', { onclick: () => go('#/day/' + after, true) }, name(after), icon('next')) : h('span')));
}

// ---------- find

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'");
const asked = { q: '', chapter: '', year: '', fav: false };

export function findView(go) {
  const pages = allPages();
  const years = [...new Set(datedItems().map(i => i.date.slice(0, 4)))].sort().reverse();
  const box = h('input', { type: 'search', value: asked.q, placeholder: 'Search words', 'aria-label': 'Search words', autocomplete: 'off', enterkeyhint: 'search', oninput: () => { asked.q = box.value; paint(); }, onkeydown: e => { if (e.key === 'Enter') box.blur(); } });
  const results = h('div.cards'), said = h('p.hint', { role: 'status' });
  const ch = h('select.chip', { 'aria-label': 'Chapter', onchange: () => { asked.chapter = ch.value; paint(); } }, h('option', { value: '' }, 'Any chapter'), S.chapters.map(c => h('option', { value: c.id }, c.name)));
  const yr = h('select.chip', { 'aria-label': 'Year', onchange: () => { asked.year = yr.value; paint(); } }, h('option', { value: '' }, 'Any year'), years.map(y => h('option', { value: y }, y)));
  ch.value = S.chapters.some(c => c.id === asked.chapter) ? asked.chapter : asked.chapter = '';
  yr.value = years.includes(asked.year) ? asked.year : asked.year = '';
  const fav = h('button.chip', { onclick: () => { asked.fav = !asked.fav; paint(); } }, icon('heart'), 'Favorites');
  const index = new Map(pages.map(p => [p.id, plain([p.title, p.text, chapterOf(p.chapter).name, p.date && showDay(p.date), LAYOUTS[p.layout],
    ...p.photos.map(x => x.caption), ...p.notes.filter(n => !isSealed(n) && !isWaiting(n)).flatMap(n => [n.text, n.from])].filter(Boolean).join(' \n '))]));
  const paint = () => {
    fav.setAttribute('aria-pressed', String(asked.fav));
    const wanted = plain(asked.q).split(/\s+/).filter(Boolean);
    const any = wanted.length || asked.chapter || asked.year || asked.fav;
    const hit = !any ? [] : pages.filter(p => (!asked.chapter || p.chapter === asked.chapter) && (!asked.fav || p.fav) &&
      (!asked.year || p.date.startsWith(asked.year) || p.photos.some(x => x.slot && x.date?.startsWith(asked.year))) && wanted.every(w => index.get(p.id).includes(w)));
    const ids = hit.map(p => p.id);
    results.replaceChildren(...hit.map(p => card(p, ids, 'Search', '#/find')));
    said.textContent = !any ? 'Search titles, words, captions and notes. Sealed notes stay secret.' : hit.length ? count(hit.length, 'page') : 'Nothing matches. Try fewer words, or another year.';
  };
  paint();
  return h('section.find.has-tabs', null, h('h1.screen-title', null, 'Find'), said, results,
    h('div.find-bar', null, h('div.chips.scroll', null, fav, ch, yr), h('div.find-box', null, icon('find'), box)));
}
