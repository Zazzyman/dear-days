// Making and changing pages. Everything saves as you go, because a baby can
// end an editing session at any moment.

import { S, LAYOUTS, newPage, putPage, putPages, putSet, erasePages, isBlank, monthName, chapterPages } from './store.js';
import { pickPhotos, takeInAll, turnPhoto, frame, visible, photoURL } from './photos.js';
import { h, icon, uid, today, showDay, shiftDay, count, sheet, ask, tell, toast, dateField, field, grow, sortable } from './util.js';
import { isSealed } from './store.js';

const LAYOUT_ART = {
  big: 'M4 4h24v18H4zM9 27h14M12 31h8',
  strip: 'M5 3h10v30H5zM7 5h6v7H7zM7 14.5h6v7H7zM7 24h6v7H7zM19 7h9M19 12h9M19 17h6',
  collage: 'M4 4h13v11H4zM19 4h9v11h-9zM4 17h9v11H4zM15 17h13v11H15zM4 32h16',
  prints: 'M4 5h11v13H4zM18 8h11v13H18zM5 20h11v13H5zM6 7h7v7H6zM20 10h7v7h-7zM7 22h7v7H7z',
  letter: 'M5 3h22v30H5zM9 9h8M9 14h14M9 18.5h14M9 23h14M9 27.5h9',
};
function layoutIcon(name) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 32 36');
  svg.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', LAYOUT_ART[name]);
  svg.append(p);
  return svg;
}

const entry = (meta, day, extra) => ({ id: uid(), photo: meta.id, caption: '', crop: null, ...extra });

export async function report({ bad, full }) {
  if (full) await tell('This phone is out of room', ['Some photos did not fit. Everything saved so far is safe.', 'Make a backup, then free up some space in your phone’s settings and add the rest.']);
  else if (bad.length) await tell(count(bad.length, 'photo') + ' could not be opened', [
    'Not added: ' + bad.slice(0, 6).join(', ') + (bad.length > 6 ? ` and ${bad.length - 6} more` : '') + '.',
    'Some computers can’t open iPhone photos that end in .heic. Add those on an iPhone instead.']);
}

// A small progress sheet for longer jobs.
export function progress(title, canStop = true) {
  let stopped = false;
  const bar = h('progress', { max: '1', value: 0 }), text = h('p.sheet-text', { role: 'status' }, 'Starting…');
  const dlg = sheet(title, close => [text, bar, canStop && h('div.stack', null, h('button.btn', { onclick: () => { stopped = true; close(); } }, 'Stop'))], { cls: 'working', onclose: () => { stopped = true; } });
  return {
    step: (word = 'Photo') => (i, n) => { text.textContent = n ? `${word} ${Math.min(i + 1, n)} of ${n}` : 'Nearly there…'; bar.value = n ? i / n : 1; },
    stopped: () => stopped,
    close: () => dlg.closeSheet(),
  };
}

// ---------- edit one page

export function editView(id, go) {
  const page = S.pages.get(id);
  if (!page || page.deleted) { go('#/', true); return h('div'); }
  const before = structuredClone(page);
  let timer = 0, dirty = false;
  const flush = async () => {
    clearTimeout(timer);
    if (!dirty) return;
    dirty = false;
    page.sample = false;
    try { await putPage(page); }
    catch (e) { dirty = true; await tell('That could not be saved', e?.name === 'QuotaExceededError' ? 'This phone is out of room. Make a backup, then free up some space.' : 'Please try again. If it keeps happening, close the app and open it again.'); }
  };
  const save = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 350); };
  const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', hidden);

  const months = page.layout === 'months';
  const root = h('section.edit');
  root.leave = async () => { document.removeEventListener('visibilitychange', hidden); await flush(); };

  // photos
  const tray = h('div.tray');
  const paintTray = () => {
    tray.replaceChildren(...page.photos.map(ph => h('div.tile', { data: { id: ph.id } },
      h('button.tile-photo', { 'aria-label': 'Crop, caption or move this photo', onclick: () => photoSheet(page, ph, changed) }, frame(ph, { shape: 1, kind: 'thumb' })),
      ph.caption && h('span.tile-cap', null, ph.caption),
      page.photos.length > 1 && h('button.grip', { 'aria-label': 'Drag to move this photo' }, icon('grip')))),
    h('button.tile.add', { onclick: addPhotos }, icon('image'), h('span', null, page.photos.length ? 'Add more' : 'Add photos')));
  };
  const addPhotos = async () => {
    const files = await pickPhotos();
    if (!files.length) return;
    const p = progress('Adding ' + count(files.length, 'photo'));
    const result = await takeInAll(files, {
      step: p.step(), stopped: p.stopped,
      each: async ({ meta, day }) => {
        page.photos.push(entry(meta));
        if (!page.date && day) { page.date = day; date.set(day); note.textContent = 'This date came from the photo. Tap it to change it.'; }
        page.sample = false;
        await putPage(page);
      },
    });
    p.close();
    changed();
    await report(result);
  };
  const changed = () => { save(); months ? paintMonths() : paintTray(); };
  sortable(tray, '.tile:not(.add)', tiles => {
    page.photos = tiles.map(t => page.photos.find(x => x.id === t.dataset.id));
    save();
  });

  // month-by-month
  const grid = h('div');
  const paintMonths = () => import('./render.js').then(({ monthsEl }) => grid.replaceChildren(monthsEl(page, 'thumb', (slot, ph) => slotTap(page, slot, ph, changed))));

  // layout, words, date
  const layouts = h('div.layouts', { role: 'radiogroup', 'aria-label': 'Layout' }, Object.entries(LAYOUTS).map(([key, name]) =>
    h('button.layout', { role: 'radio', 'aria-checked': String(page.layout === key), onclick: e => {
      page.layout = key;
      layouts.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(b === e.currentTarget)));
      save();
    } }, layoutIcon(key), h('span', null, name))));
  const title = h('input', { type: 'text', value: page.title, maxlength: '300', autocomplete: 'off', enterkeyhint: 'done', placeholder: 'A title for this page', oninput: () => { page.title = title.value; save(); } });
  const date = dateField({ value: page.date, onchange: v => { page.date = v; note.textContent = ''; save(); } });
  const note = h('p.hint', { role: 'status' });
  const words = grow(h('textarea', { rows: '4', placeholder: 'What happened? What do you want to remember?', oninput: () => { page.text = words.value; save(); } }));
  words.value = page.text;
  const chapter = h('select', { onchange: () => { page.chapter = chapter.value; page.order = 1 + Math.max(0, ...chapterPages(chapter.value, true).filter(x => x !== page).map(x => x.order)); save(); } },
    S.chapters.map(c => h('option', { value: c.id }, c.name)));
  chapter.value = page.chapter;

  // notes
  const notes = h('div.note-list');
  const paintNotes = () => notes.replaceChildren(...page.notes.map(n => h('button.note-row', { onclick: () => isSealed(n) && n.by !== S.set.device ? sealedElsewhere(page, n, paintNotes) : noteSheet(page, n, paintNotes) },
    icon('note'), h('span', null, isSealed(n) ? 'Sealed until ' + showDay(n.until) : n.until && !n.opened ? 'An envelope, ready to open' : n.text.slice(0, 80)))),
  h('button.btn', { onclick: () => noteSheet(page, null, paintNotes) }, icon('plus'), 'Write a note'));

  const done = async () => {
    await root.leave();
    if (isBlank(page) && !page.first) { await erasePages([page.id]); go(before.draft ? 'back' : '#/chapter/' + page.chapter, true); return; }
    if (page.draft) { delete page.draft; page.sample = false; await putPage(page); }
    go('#/page/' + page.id, true);
  };
  const undo = async () => {
    if (!await ask(before.draft ? 'Throw this new page away?' : 'Undo everything you changed just now?', before.draft ? 'It has not been added to the book yet.' : 'The page goes back to how it was when you opened it.', before.draft ? 'Throw it away' : 'Undo my changes', { danger: true, no: 'Keep it' })) return;
    clearTimeout(timer);
    dirty = false;
    document.removeEventListener('visibilitychange', hidden);
    if (before.draft) { await erasePages([page.id]); go('back', true); } else { await putPage(before); go('#/page/' + page.id, true); }
  };

  root.append(
    h('h1.screen-title', null, before.draft ? 'New page' : 'Edit page'),
    ...(months
      ? [h('p.hint', null, 'Tap a month to add its photo and a few words.'), grid]
      : [h('h2.section', null, 'Photos'), tray, h('p.hint', null, 'Tap a photo to crop it or add a caption. Drag the dots to change the order.'),
        h('h2.section', null, 'Layout'), layouts]),
    field('Title', title),
    h('div.field', null, h('span.label', null, 'Date'), date, note),
    field(page.layout === 'letter' ? 'Your letter' : 'Words', words),
    field('Chapter', chapter),
    h('h2.section', null, 'Notes on this page'), notes,
    h('p.hint', null, 'Everything saves by itself as you go.'),
    h('div.dock', null,
      h('button.btn', { onclick: undo }, before.draft ? 'Throw away' : 'Undo changes'),
      h('button.btn.primary', { onclick: done }, icon('check'), before.draft ? 'Add to book' : 'Done')));
  months ? paintMonths() : paintTray();
  paintNotes();
  return root;
}

function sealedElsewhere(page, n, after) {
  sheet('Sealed until ' + showDay(n.until), close => [
    h('p.sheet-text', null, 'It opens by itself when the day comes.'),
    h('div.stack', null, h('button.btn.primary', { onclick: close }, 'Leave it sealed'),
      h('button.btn.danger-text', { onclick: async () => { close(); removeNote(page, n, after); } }, 'Remove this note')),
  ]);
}

// ---------- one month's slot

export async function slotTap(page, slot, ph, after) {
  if (ph) return photoSheet(page, ph, after, monthName(slot));
  const [file] = await pickPhotos(false);
  if (!file) return;
  const p = progress('Adding the photo', false);
  const result = await takeInAll([file], { each: async ({ meta, day }) => {
    page.photos = page.photos.filter(x => x.slot !== slot);
    page.photos.push(entry(meta, day, { slot, date: day }));
    page.photos.sort((a, b) => a.slot - b.slot);
    page.sample = false;
    await putPage(page);
  } });
  p.close();
  after();
  await report(result);
  const added = page.photos.find(x => x.slot === slot);
  if (added) photoSheet(page, added, after, monthName(slot));
}

// ---------- one photo: caption, crop, move, remove

export function photoSheet(page, ph, after, title = 'This photo') {
  let timer;
  const holder = h('div.ps-photo');
  const shape = ph.slot ? 1 : undefined;
  const paint = () => holder.replaceChildren(frame(ph, { shape, kind: 'full' }));
  paint();
  const cap = h('input', { type: 'text', value: ph.caption, maxlength: '300', autocomplete: 'off', enterkeyhint: 'done', placeholder: 'A few words about this photo', oninput: () => { ph.caption = cap.value; clearTimeout(timer); timer = setTimeout(() => putPage(page).catch(() => {}), 500); } });
  const move = d => {
    const list = page.photos, i = list.indexOf(ph), j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    order();
  };
  const at = h('span.ps-at'), sooner = h('button.btn', { onclick: () => move(-1) }, icon('back'), 'Earlier'), later = h('button.btn', { onclick: () => move(1) }, 'Later', icon('next'));
  const order = () => { const i = page.photos.indexOf(ph); at.textContent = `${i + 1} of ${page.photos.length}`; sooner.disabled = i === 0; later.disabled = i === page.photos.length - 1; };
  order();
  sheet(title, close => [
    holder,
    field('Caption', cap),
    ph.slot && h('div.field', null, h('span.label', null, 'Date'), dateField({ value: ph.date || '', onchange: v => { if (v) ph.date = v; else delete ph.date; } })),
    !ph.slot && page.photos.length > 1 && h('div.pair.three', null, sooner, at, later),
    h('div.pair', null,
      h('button.btn', { onclick: async () => {
        const next = await cropTool(ph, page.layout === 'strip' ? 1.25 : page.layout === 'months' || page.layout === 'prints' ? 1 : 0);
        if (next) { ph.photo = next.photo; ph.crop = next.crop; paint(); }
      } }, icon('crop'), 'Crop or turn'),
      h('button.btn.danger-text', { onclick: () => {
        const i = page.photos.indexOf(ph);
        page.photos.splice(i, 1);
        close();
        toast('Photo taken off the page.', 'Undo', () => { page.photos.splice(i, 0, ph); after(); });
      } }, icon('trash'), 'Remove')),
    h('div.stack', null, h('button.btn.primary', { onclick: close }, 'Done')),
  ], { onclose: after });
}

// ---------- crop. The saved photo is never cut, so a crop can always be redone.

export function cropTool(ph, locked = 0) {
  return new Promise(resolve => {
    let photo = ph.photo, meta = S.photos.get(photo), out = null;
    const start = ph.crop && visible(ph);
    let shape = locked || (start ? start.shape : meta.w / meta.h);
    let zoom = 1, cx, cy;
    const fit = () => ({ w: Math.min(meta.w, meta.h * shape), h: Math.min(meta.w, meta.h * shape) / shape });
    const rect = () => { const f = fit(); return { w: f.w / zoom, h: f.h / zoom }; };
    const clamp = () => {
      zoom = Math.min(6, Math.max(1, zoom));
      const r = rect();
      cx = Math.min(meta.w - r.w / 2, Math.max(r.w / 2, cx));
      cy = Math.min(meta.h - r.h / 2, Math.max(r.h / 2, cy));
    };
    const reset = () => { zoom = 1; cx = meta.w / 2; cy = meta.h / 2; };
    if (start) {
      const v = visible(ph, shape);
      cx = (v.x + v.w / 2) * meta.w; cy = (v.y + v.h / 2) * meta.h;
      zoom = fit().w / (v.w * meta.w);
    } else { const v = visible(ph, shape); cx = (v.x + v.w / 2) * meta.w; cy = (v.y + v.h / 2) * meta.h; }

    const img = h('img', { alt: '', draggable: 'false' });
    const box = h('div.crop-box', null, img), stage = h('div.crop-stage', null, box);
    const slider = h('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Zoom', oninput: () => { zoom = 6 ** (slider.value / 100); paint(); } });
    const paint = () => {
      clamp();
      const W = stage.clientWidth - 40, H = stage.clientHeight - 30;
      const bw = Math.min(W, H * shape), r = rect(), k = bw / r.w;
      box.style.width = bw + 'px'; box.style.height = bw / shape + 'px';
      img.style.width = meta.w * k + 'px'; img.style.height = meta.h * k + 'px';
      img.style.transform = `translate(${-(cx - r.w / 2) * k}px, ${-(cy - r.h / 2) * k}px)`;
      slider.value = Math.log(zoom) / Math.log(6) * 100;
      paint.k = k;
    };
    const shapes = locked ? h('p.crop-note', null, 'Photos in this layout all share one shape.') : h('div.chips', null, [['Whole photo', 0], ['Square', 1], ['Tall', 4 / 5], ['Wide', 3 / 2]].map(([name, s]) =>
      h('button.chip', { onclick: () => { shape = s || meta.w / meta.h; if (!s) reset(); else zoom = 1; paint(); } }, name)));

    const fingers = new Map();
    stage.addEventListener('pointerdown', e => { stage.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    stage.addEventListener('pointermove', e => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      const was = fingers.size === 2 ? spread() : 0;
      cx -= (e.clientX - f.x) / fingers.size / paint.k;
      cy -= (e.clientY - f.y) / fingers.size / paint.k;
      f.x = e.clientX; f.y = e.clientY;
      if (was) zoom *= spread() / was;
      paint();
    });
    for (const t of ['pointerup', 'pointercancel']) stage.addEventListener(t, e => fingers.delete(e.pointerId));
    stage.addEventListener('wheel', e => { e.preventDefault(); zoom *= e.deltaY < 0 ? 1.08 : 1 / 1.08; paint(); }, { passive: false });

    const turn = h('button.btn', { onclick: async () => {
      turn.disabled = true;
      try {
        const whole = Math.abs(shape - meta.w / meta.h) < .001;
        meta = await turnPhoto(photo);
        photo = meta.id;
        if (!locked && whole) shape = meta.w / meta.h;
        reset();
        img.src = await photoURL(photo, 'full');
        await img.decode().catch(() => {});
        paint();
      } finally { turn.disabled = false; }
    } }, icon('turn'), 'Turn');

    const dlg = h('dialog.crop', { 'aria-label': 'Crop' }, stage,
      h('div.crop-tools', null, shapes, h('div.zoom', null, h('span', { 'aria-hidden': 'true' }, 'Zoom'), slider),
        h('div.pair.three', null, h('button.btn', { onclick: () => dlg.close() }, 'Cancel'), turn, h('button.btn.primary', { onclick: () => {
          clamp();
          const r = rect(), c = { x: (cx - r.w / 2) / meta.w, y: (cy - r.h / 2) / meta.h, w: r.w / meta.w, h: r.h / meta.h };
          out = { photo, crop: c.w > .999 && c.h > .999 ? null : c };
          dlg.close();
        } }, 'Use this'))));
    const again = () => paint();
    addEventListener('resize', again);
    dlg.addEventListener('close', () => { removeEventListener('resize', again); dlg.remove(); resolve(out); });
    document.body.append(dlg);
    dlg.showModal();
    dlg.tabIndex = -1;
    dlg.focus();
    photoURL(photo, 'full').then(u => { img.src = u; });
    paint();
  });
}

// ---------- write a note, sealed or not

async function removeNote(page, n, after) {
  const i = page.notes.indexOf(n);
  page.notes.splice(i, 1);
  await putPage(page);
  after?.();
  dispatchEvent(new Event('refresh'));
  toast('Note removed.', 'Undo', async () => { page.notes.splice(i, 0, n); await putPage(page); after?.(); dispatchEvent(new Event('refresh')); });
}

export function noteSheet(page, n, after) {
  // What is being written is kept as it is typed, so a stray tap or a closed app never loses it.
  const kept = S.set.note?.page === page.id && S.set.note.id === (n?.id || '') ? S.set.note.text : null;
  let timer, saved = false;
  const text = grow(h('textarea.hand', { rows: '4', placeholder: 'Write your note here', autofocus: !n, oninput: () => {
    clearTimeout(timer);
    timer = setTimeout(() => { S.set.note = { page: page.id, id: n?.id || '', text: text.value }; putSet().catch(() => {}); }, 300);
  } }));
  text.value = kept ?? n?.text ?? '';
  const from = h('input', { type: 'text', value: n ? n.from : S.set.sign, maxlength: '100', autocomplete: 'off', placeholder: 'Leave empty for no name' });
  const toggle = h('input', { type: 'checkbox', role: 'switch', checked: !!n?.until, onchange: () => paint() });
  const when = dateField({ value: n?.until || '', empty: 'Pick the day it opens', label: 'The day it opens', min: shiftDay(today(), 1), onchange: () => paint() });
  const warn = h('p.hint', { role: 'status' });
  const seal = h('div.seal-date', null, when, warn);
  const paint = () => {
    seal.hidden = !toggle.checked;
    warn.textContent = !when.value ? 'An anniversary or a birthday, for example.' : when.value <= today() ? 'That day has already come, so the envelope can be opened straight away.'
      : 'It stays an envelope until then, in the book, the slideshow and the PDF.';
  };
  paint();
  sheet(n ? 'Your note' : 'Write a note', close => [
    field('Note', text),
    field('From', from),
    h('label.switch', null, h('span', null, 'Seal it until a day you pick'), toggle),
    seal,
    h('div.stack', null,
      h('button.btn.primary', { onclick: async () => {
        if (!text.value.trim()) { text.focus(); return; }
        if (toggle.checked && !when.value) { warn.textContent = 'Pick a day first, or switch the seal off.'; return; }
        const next = n || { id: uid(), by: S.set.device, made: Date.now(), opened: 0 };
        const until = toggle.checked ? when.value : '';
        if (until !== next.until) next.opened = 0;
        Object.assign(next, { text: text.value.trim(), from: from.value.trim(), until });
        if (!n) page.notes.push(next);
        if (from.value.trim() && !S.set.sign) { S.set.sign = from.value.trim(); await putSet(); }
        page.sample = false;
        saved = true;
        clearTimeout(timer);
        delete S.set.note;
        await putPage(page);
        close();
        after?.();
        if (!after) dispatchEvent(new Event('refresh'));
      } }, 'Put it on the page'),
      n && h('button.btn.danger-text', { onclick: () => { saved = true; close(); removeNote(page, n, after); } }, 'Remove this note')),
  ], { onclose: () => {
    clearTimeout(timer);
    if (saved || !text.value.trim() || text.value === (n?.text || '')) { if (S.set.note && !saved) { delete S.set.note; putSet().catch(() => {}); } return; }
    S.set.note = { page: page.id, id: n?.id || '', text: text.value };
    putSet().catch(() => {});
    toast('Your note is not on the page yet.', 'Keep writing', () => noteSheet(page, n, after));
  } });
}

// ---------- quick add: pick a photo, write a line, done

export async function quickAdd(chapterId) {
  const files = await pickPhotos();
  if (files.length) quickSheet(null, files, chapterId);
}

export function quickSheet(page, files = [], chapterId) {
  page ||= { ...newPage(chapterId || (S.chapters.some(c => c.id === S.set.lastChapter) ? S.set.lastChapter : S.chapters[S.chapters.length - 1].id)), draft: true, quick: true, taken: {} };
  page.taken ||= {};
  let ready = !files.length, stop = false, saved = false, how = 'one', byHand = !!page.date && !Object.values(page.taken).includes(page.date);
  const many = () => Math.max(files.length, page.photos.length) > 1;

  const peek = h('div.qa-peek');
  const line = h('textarea', { rows: '2', placeholder: 'Write a line', 'aria-label': 'Write a line', oninput: () => { page.text = line.value; keep(); } });
  line.value = page.text;
  const hint = h('p.hint', { role: 'status' });
  const date = dateField({ value: page.date, onchange: v => { page.date = v; byHand = true; paint(); keep(); } });
  const todayBtn = h('button.chip', { onclick: () => { date.set(today(), true); } }, 'Today');
  const chips = h('div.chips.scroll', { role: 'radiogroup', 'aria-label': 'Chapter' }, S.chapters.map(c => h('button.chip', { role: 'radio', data: { id: c.id }, onclick: () => { page.chapter = c.id; paint(); keep(); } }, c.name)));
  const ways = h('div.chips', { role: 'radiogroup', 'aria-label': 'How to add these photos' }, [['one', 'All on one page'], ['day', 'A page for each day'], ['each', 'A page for each photo']].map(([k, t]) =>
    h('button.chip', { role: 'radio', data: { id: k }, onclick: () => { how = k; paint(); } }, t)));
  const add = h('button.btn.primary', { onclick: () => finish() });
  const dateRow = h('div.qa-date', null, date, todayBtn);
  const bar = h('progress', { max: '1', value: 0 });

  let timer;
  const keep = () => { clearTimeout(timer); timer = setTimeout(() => { if (!saved && page.photos.length) putPage(page, { count: false }).catch(() => {}); }, 300); };
  const groups = () => {
    if (how === 'each') return page.photos.map(ph => ({ day: page.taken[ph.photo] || '', photos: [ph] }));
    const map = new Map();
    for (const ph of page.photos) { const d = page.taken[ph.photo] || ''; if (!map.has(d)) map.set(d, []); map.get(d).push(ph); }
    return [...map].map(([day, photos]) => ({ day, photos }));
  };
  const paint = () => {
    chips.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-checked', String(c.dataset.id === page.chapter)));
    ways.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-checked', String(c.dataset.id === how)));
    ways.hidden = !many();
    const split = how !== 'one';
    line.hidden = split; dateRow.hidden = split;
    todayBtn.hidden = !!page.date;
    const none = page.photos.filter(ph => !page.taken[ph.photo]).length;
    if (split) hint.textContent = !ready ? '' : `Dates come from the photos.` + (none ? ` ${count(none, 'photo has', 'photos have')} no date, so ${none === 1 ? 'its page' : 'their pages'} will be left blank for you to fill in.` : '');
    else if (byHand || !ready) hint.textContent = '';
    else hint.textContent = page.date ? 'This date came from the photo. Tap it to change it.' : 'No date was found in this photo. Add one if you know it.';
    bar.hidden = ready;
    add.disabled = !ready || !page.photos.length;
    const n = ready ? (split ? groups().length : 1) : 0;
    add.textContent = !ready ? `Getting photos ready…` : n > 1 ? `Add ${n} pages` : 'Add to book';
    const show = page.photos.slice(0, many() ? 5 : 1);
    if (peek.dataset.n !== String(page.photos.length) && show.length) {
      peek.dataset.n = page.photos.length;
      peek.replaceChildren(...show.map(ph => frame(ph, { shape: 1, kind: 'thumb' })), page.photos.length > show.length ? h('span.more-n', null, '+' + (page.photos.length - show.length)) : '');
    }
  };

  const dlg = sheet(files.length > 1 ? count(files.length, 'photo') : 'New memory', () => [
    h('div.qa-top', { class: many() ? 'many' : '' }, peek, line), bar, ways, dateRow, hint, chips, h('div.stack', null, add),
  ], { cls: 'quick', onclose: async () => {
    stop = true;
    clearTimeout(timer);
    if (saved) return;
    if (!page.photos.length) { await erasePages([page.id]); return; }
    await putPage(page, { count: false });
    toast('Not added yet.', 'Keep going', () => quickSheet(page));
    dispatchEvent(new Event('refresh'));
  } });
  paint();
  const chosen = chips.querySelector('[aria-checked=true]');
  if (chosen) chips.scrollLeft = chosen.offsetLeft - 18;

  const finish = async () => {
    saved = true;
    clearTimeout(timer);
    const { draft, quick, taken, ...rest } = page;
    S.set.lastChapter = page.chapter;
    let pages;
    if (how === 'one') pages = [{ ...rest, layout: page.photos.length > 1 ? 'collage' : 'big' }];
    else {
      let order = page.order;
      pages = groups().sort((a, b) => (a.day || '9') < (b.day || '9') ? -1 : 1).map(({ day, photos }) =>
        ({ ...newPage(page.chapter), order: order++, date: day, photos, layout: photos.length > 1 ? 'collage' : 'big' }));
      await erasePages([page.id]);
    }
    await putPages(pages);
    navigator.vibrate?.(10);
    dlg.closeSheet();
    dispatchEvent(new Event('refresh'));
    const name = S.chapters.find(c => c.id === page.chapter).name;
    toast(pages.length > 1 ? `${pages.length} pages added to ${name}.` : `Added to ${name}.`, 'Look', () => { location.hash = pages.length > 1 ? '#/chapter/' + page.chapter : '#/page/' + pages[0].id; });
  };

  if (files.length) takeInAll(files, {
    stopped: () => stop,
    step: (i, n) => { bar.value = i / n; if (n > 1 && i < n) add.textContent = `Getting photo ${i + 1} of ${n} ready…`; },
    each: async ({ meta, day }) => {
      page.photos.push(entry(meta));
      if (day) page.taken[meta.id] = day;
      if (day && !byHand && (!page.date || page.photos.length === 1)) { page.date = day; date.set(day); }
      await putPage(page, { count: false });
      if (page.photos.length <= 6) paint();
    },
  }).then(async result => {
    if (stop) return;
    ready = true;
    paint();
    if (!page.photos.length) dlg.closeSheet();
    await report(result);
  });
}
