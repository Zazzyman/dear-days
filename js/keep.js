// Keeping the book safe and passing it on: send, load, back up, PDF, space.

import { S, start, spaceUsed, trashed, putPage, putSet, erasePages, backedUp, chapterPages, allPages, isBlank, tidy, chapterOf } from './store.js';
import { h, icon, bytes, count, sheet, ask, tell, toast, showDay, field, canShare, shareFile, isInstalled, isPhoneApple } from './util.js';
import { gather, writeBook, readBook, plan, addBook, ENDING } from './bookfile.js';
import { makePdf } from './pdf.js';
import { progress } from './editor.js';
import { frame } from './photos.js';

export const VERSION = '1.0';

const oops = async (title, e) => {
  if (!e?.plain) console.error(e);
  await tell(title, e?.plain ? e.message : e?.name === 'QuotaExceededError' ? 'This phone is out of room. Free up some space in its settings, then try again. Nothing in your book was lost.'
    : /too big/.test(e?.message) ? e.message : 'Something went wrong. Nothing in your book was changed. Close the app, open it again and try once more.');
};

// iPhones only open the share menu straight after a tap, so there are always
// two steps: make the file, then a button that sends it.
function handOver(file, { title, lines, button, after }) {
  sheet(title, close => [
    ...lines.map(t => h('p.sheet-text', null, t)),
    h('p.file-chip', null, icon('book'), h('span', null, file.name, h('small', null, bytes(file.size)))),
    h('div.stack', null, h('button.btn.primary', { onclick: async () => {
      const sent = await shareFile(file);
      if (!sent) return;
      close();
      after?.();
      if (!canShare(file)) toast('Saved to your Downloads folder.');
    } }, icon(canShare(file) ? 'share' : 'load'), canShare(file) ? button : 'Save the file')),
  ]);
}

// ---------- send the book, or one chapter

export function sendSheet(chapterId) {
  const pack = gather(chapterId ? 'chapter' : 'book', chapterId);
  if (!pack.pages.length) return tell('Nothing to send yet', 'Add a page first. Blank pages and the sample page are never sent.');
  const big = pack.size > 95e6;
  sheet(chapterId ? `Send “${chapterOf(chapterId).name}”` : 'Send the book', close => [
    h('p.sheet-text', null, `This makes one file with ${count(pack.pages.length, 'page')} and ${count(pack.photos.length, 'photo')}, about ${bytes(pack.size)}.`),
    pack.sealed > 0 && h('p.sheet-text', null, `${count(pack.sealed, 'sealed note')} will stay closed on the other phone until ${pack.sealed === 1 ? 'its' : 'each one’s'} day.`),
    h('p.sheet-text', null, big ? 'That is too big for most texts and emails. Use AirDrop with both phones side by side.' : 'AirDrop works best with both phones side by side. A text message works too.'),
    h('p.hint', null, 'The two phones don’t update each other. If you add more later, send a new file.'),
    h('div.stack', null, h('button.btn.primary', { onclick: () => { close(); build(pack, 'Making the book file', { title: 'Your book file is ready', button: 'Send it',
      lines: ['On the other phone, save it to Files. Then open Dear Days there and choose Load a book file.'] }); } }, 'Make the file')),
  ]);
}

export function backupSheet() {
  const pack = gather('backup');
  if (!pack.pages.length) return tell('Nothing to back up yet', 'Once you have added a page, come back here.');
  sheet('Save a backup', close => [
    h('p.sheet-text', null, `This saves ${count(pack.pages.length, 'page')} and ${count(pack.photos.length, 'photo')} in one file, about ${bytes(pack.size)}.`),
    h('p.sheet-text', null, 'Keep it somewhere outside this app, like iCloud Drive in the Files app. If the phone is ever lost or erased, that file brings everything back.'),
    pack.sealed > 0 && h('p.hint', null, 'After a restore on a new phone, sealed notes stay sealed, even ones you wrote yourself.'),
    h('div.stack', null, h('button.btn.primary', { onclick: () => { close(); build(pack, 'Making your backup', { title: 'Your backup is ready', button: 'Save it',
      lines: ['Tap Save it, then choose Save to Files.'], after: async () => { await backedUp(); toast('Backed up. Well done.'); dispatchEvent(new Event('refresh')); } }); } }, 'Make the backup')),
  ]);
}

async function build(pack, title, next) {
  const p = progress(title);
  try {
    const file = await writeBook(pack, p.step(), p.stopped);
    if (!file) return;
    p.close();
    handOver(file, next);
  } catch (e) { p.close(); await oops('The file could not be made', e); }
}

// ---------- load a book file or a backup

export function pickBook() {
  const input = h('input.pick', { type: 'file', tabindex: '-1', 'aria-hidden': 'true' });
  input.addEventListener('change', () => { const f = input.files[0]; input.remove(); if (f) loadBook(f); });
  input.addEventListener('cancel', () => input.remove());
  document.querySelectorAll('input.pick').forEach(i => i.remove());
  document.body.append(input);
  input.click();
}

export async function loadBook(file) {
  let data, todo;
  try { data = await readBook(file); todo = plan(data); }
  catch (e) { return oops('That file could not be loaded', e); }
  const extra = todo.add.length + todo.fill.length;
  const notes = todo.notes.reduce((n, x) => n + x.fresh.length, 0);
  const coverAsk = todo.hasCover && !todo.coverIsFree && !(S.book.title === data.book.title && S.book.color === data.book.color && S.book.photo?.photo === data.book.photo?.photo);
  if (!extra && !notes && !todo.differ.length && !(todo.hasCover && todo.coverIsFree)) {
    return tell('You already have all of this', `All ${count(todo.same, 'page')} in this file ${todo.same === 1 ? 'is' : 'are'} in your book. Nothing was changed.`);
  }
  const copies = h('input', { type: 'checkbox', role: 'switch' }), cover = h('input', { type: 'checkbox', role: 'switch' });
  const mine = allPages().filter(p => !p.sample).length;
  const go = h('button.btn.primary');
  const label = () => { const n = extra + (copies.checked ? todo.differ.length : 0); go.textContent = n ? `Add ${count(n, 'page')}` : notes ? `Add ${count(notes, 'note')}` : cover.checked || todo.coverIsFree ? 'Use this cover' : 'Nothing to add'; go.disabled = !n && !notes && !cover.checked && !todo.coverIsFree; };
  copies.onchange = cover.onchange = label;
  label();
  sheet(data.book?.title ? `“${data.book.title}”` : data.kind === 'backup' ? 'A Dear Days backup' : 'A Dear Days book', close => {
    go.addEventListener('click', async () => {
      close();
      const p = progress('Adding to your book');
      try {
        if (!S.set.started) { await start(false); todo = plan(data); }
        const got = await addBook(data, todo, { copies: copies.checked, cover: cover.checked, step: p.step(), stopped: p.stopped });
        if (!got) return toast('Stopped. No pages were added.');
        p.close();
        // A whole book on a phone that has nothing yet is a gift, so it arrives wrapped.
        if (!mine && got.pages && data.kind === 'book' && data.book) return dispatchEvent(new CustomEvent('gift', { detail: data.giver }));
        location.hash = '#/';
        dispatchEvent(new Event('refresh'));
        toast(data.kind === 'backup' && !mine ? 'Your book is back.' : got.pages ? `${count(got.pages, 'page')} added.` : 'Done.');
      } catch (e) { p.close(); await oops('The pages could not be added', e); }
    });
    return [
      extra > 0 && h('p.sheet-text', null, `This file has ${count(extra, 'page')} that ${extra === 1 ? 'is' : 'are'} new to this phone. Add ${extra === 1 ? 'it' : 'them'} to your book?`),
      notes > 0 && h('p.sheet-text', null, `${count(notes, 'new note')} will be added to pages you already have.`),
      mine > 0 && h('p.sheet-text', null, `Your own ${count(mine, 'page')} ${mine === 1 ? 'stays' : 'stay'} exactly as ${mine === 1 ? 'it is' : 'they are'}.`),
      todo.same > 0 && h('p.hint', null, `${count(todo.same, 'page')} you already have will be skipped.`),
      todo.differ.length > 0 && h('label.switch', null, h('span', null, `${count(todo.differ.length, 'page')} ${todo.differ.length === 1 ? 'is' : 'are'} different from yours. Also add the file’s version as extra pages`), copies),
      coverAsk && h('label.switch', null, h('span', null, 'Use the cover from this file instead of yours'), cover),
      h('div.stack', null, go, h('button.btn', { onclick: close }, 'Not now')),
    ];
  });
}

// ---------- PDF

const printable = p => !isBlank(p) && !p.sample;

export function pdfSheet(chapterId) {
  if (!(chapterId ? chapterPages(chapterId) : allPages()).filter(printable).length) return tell('Nothing to print yet', 'Add a page first.');
  const what = h('select', null, h('option', { value: '' }, 'The whole book'), S.chapters.filter(c => chapterPages(c.id).some(printable)).map(c => h('option', { value: c.id }, c.name)));
  what.value = chapterId || '';
  const paper = h('select', null, h('option', { value: 'letter' }, 'US Letter'), h('option', { value: 'a4' }, 'A4'));
  const cream = h('input', { type: 'checkbox', role: 'switch' });
  sheet('Save as a PDF', close => [
    field('What to include', what), field('Paper', paper),
    h('label.switch', null, h('span', null, 'Cream pages', h('small', null, 'Lovely from a print shop. Leave off at home to save ink.')), cream),
    h('div.stack', null, h('button.btn.primary', { onclick: async () => {
      close();
      const p = progress('Making the PDF');
      try {
        const made = await makePdf({ chapterId: what.value, paper: paper.value, cream: cream.checked, step: p.step('Page'), stopped: p.stopped });
        if (!made) return;
        p.close();
        const file = new File([made.blob], made.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() + '.pdf', { type: 'application/pdf' });
        handOver(file, { title: 'Your PDF is ready', button: 'Save or print', lines: [`${count(made.sheets, 'sheet')}. From the share menu you can print it, save it to Files or send it.`] });
      } catch (e) { p.close(); await oops('The PDF could not be made', e); }
    } }, 'Make the PDF')),
  ]);
}

// ---------- the More screen

const row = (ic, name, sub, run) => h('button.more-row', { onclick: run }, icon(ic), h('span', null, name, sub && h('small', null, sub)), icon('next', 'go'));

export function moreView(go) {
  const { photos, n } = spaceUsed();
  const usage = h('div.space', null, h('div.space-top', null, h('strong', null, bytes(photos)), h('span', null, `used by ${count(n, 'photo')}`)), h('p.hint', null, 'Checking how much room is left…'));
  navigator.storage?.estimate?.().then(({ quota }) => {
    const p = usage.querySelector('p');
    if (!quota) { p.textContent = 'Photos are shrunk when you add them, and stay sharp enough to print.'; return; }
    const room = Math.max(0, quota - photos), each = n ? photos / n : 9e5;
    usage.querySelector('.space-top').after(h('progress', { max: '1', value: Math.max(photos ? .012 : 0, photos / quota) }));
    p.textContent = `Room for ${room / each > 2000 ? 'thousands' : 'about ' + Math.floor(room / each / 10) * 10} more. Photos are shrunk when you add them, and stay sharp enough to print.`;
  }).catch(() => {});
  const last = S.set.lastBackup;
  const offline = h('p.hint', null, '');
  navigator.serviceWorker?.ready.then(() => { offline.textContent = 'Ready to use without internet.'; });
  const sign = () => {
    const input = h('input', { type: 'text', value: S.set.sign, maxlength: '100', autocomplete: 'off', enterkeyhint: 'done', autofocus: true });
    sheet('Your name on notes', close => [field('Sign my notes as', input, 'This fills in “From” when you write a note. You can leave it empty.'),
      h('div.stack', null, h('button.btn.primary', { onclick: async () => { S.set.sign = input.value.trim(); await putSet(); close(); dispatchEvent(new Event('refresh')); } }, 'Save'))]);
  };
  const scenes = h('input', { type: 'checkbox', role: 'switch', checked: S.set.scenes !== false, onchange: () => { S.set.scenes = scenes.checked; putSet(); } });
  return h('section.more.has-tabs', null, h('h1.screen-title', null, 'More'),
    h('div.group', null,
      row('safe', 'Save a backup', last ? 'Last one: ' + showDay(last) : 'You have not made one yet', backupSheet),
      row('load', 'Load a book file', 'A book someone sent you, or a backup', pickBook),
      row('share', 'Send the book', 'One file, ready for another phone', () => sendSheet()),
      row('print', 'Save as a PDF', 'The whole book or one chapter', () => pdfSheet())),
    h('h2.section', null, 'Space on this phone'), usage,
    h('div.group', null,
      row('edit', 'Your name on notes', S.set.sign || 'Not set', sign),
      h('label.more-row.switch', null, icon('spark'), h('span', null, 'Opening scenes', h('small', null, 'The book opening, gifts and sealed notes. A tap skips any of them.')), scenes),
      row('trash', 'Recently deleted', trashed().length ? count(trashed().length, 'page') : 'Empty', () => go('#/trash')),
      row('info', 'Good to know', 'Where your photos live, and how to keep them safe', () => go('#/about'))),
    h('p.colophon', null, 'Dear Days ' + VERSION), offline);
}

export function trashView(go) {
  const list = trashed();
  return h('section', null, h('h1.screen-title', null, 'Recently deleted'),
    h('p.hint', null, list.length ? 'Pages stay here for 30 days, then they are gone for good.' : 'Nothing here.'),
    h('div.sort-list', null, list.map(p => h('div.sort-row', null,
      p.photos[0] && h('span.ch-photo', null, frame(p.photos[0], { shape: 1, kind: 'thumb' })),
      h('span', null, p.title.trim() || p.text.trim().slice(0, 40) || 'Untitled', h('small', null, count(p.photos.length, 'photo'))),
      h('button.btn.small', { onclick: async () => { delete p.deleted; if (!S.chapters.some(c => c.id === p.chapter)) p.chapter = S.chapters[0].id; await putPage(p, { count: false }); dispatchEvent(new Event('refresh')); toast('It is back in ' + chapterOf(p.chapter).name + '.'); } }, 'Bring back')))),
    h('div.dock', null, h('button.round', { 'aria-label': 'Back', onclick: () => go('#/more') }, icon('back')),
      list.length > 0 && h('button.btn.danger-text', { onclick: async () => {
        if (!await ask(`Erase ${count(list.length, 'page')} for good?`, 'This can’t be undone.', 'Erase for good', { danger: true, no: 'Keep them' })) return;
        await erasePages(list.map(p => p.id)); await tidy(); dispatchEvent(new Event('refresh'));
      } }, 'Erase all now')));
}

export const FACTS = [
  ['image', 'This is a copy', 'Dear Days keeps smaller copies of your photos. Keep the originals in your Photos app.'],
  ['book', 'It lives on this phone only', 'Nothing is uploaded, and there is no account. The app has no way to send your photos anywhere by itself.'],
  ['share', 'Two phones don’t update each other', 'What you add here stays here until you send a book file. Loading a file adds pages. It never replaces yours.'],
  ['safe', 'Back up now and then', 'Phones can erase saved website data, and removing the app’s icon erases the book. A backup file brings it all back.'],
];

export function aboutView(go) {
  return h('section', null, h('h1.screen-title', null, 'Good to know'),
    h('div.facts', null, FACTS.map(([ic, t, d]) => h('div.fact', null, icon(ic), h('div', null, h('h2', null, t), h('p', null, d)))),
      h('div.fact', null, icon('note'), h('div', null, h('h2', null, 'Sealed notes'), h('p', null, 'A sealed note opens by the date on the phone. It is an envelope, not a safe: it keeps a surprise, but it is not for real secrets.'))),
      isPhoneApple() && !isInstalled() && h('div.fact', null, icon('load'), h('div', null, h('h2', null, 'Use it from your home screen'), h('p', null, 'Safari and the home screen app save separately. Pages you add here in Safari won’t show in the app.')))),
    h('div.dock', null, h('button.round', { 'aria-label': 'Back', onclick: () => go('#/more') }, icon('back'))));
}

export { ENDING };
