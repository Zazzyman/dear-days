// Starts the app, shows the right screen, and works without internet.

import { S, load, start, tidy, onOtherWindow, allPages, putSet } from './store.js';
import { $, h, icon, toast, today, still, isInstalled, isPhoneApple } from './util.js';
import { textures, paintCloth, coverEl } from './render.js';
import { launch, giftView, lift } from './scenes.js';
import { homeView, openCover, coverView, chapterView, chaptersView, orderView, pageView, timelineView, dayView, findView } from './views.js';
import { moreView, trashView, aboutView, pickBook, FACTS } from './keep.js';
import { editView, quickAdd } from './editor.js';

const main = $('#main'), tabs = $('#tabs');
try { document.documentElement.dataset.color = localStorage.color || 'pine'; } catch { /* only a head start on the color */ }
const ROUTES = {
  '': [homeView, 'home'], cover: [coverView], chapter: [chapterView], chapters: [chaptersView], order: [orderView], page: [pageView], edit: [editView],
  timeline: [timelineView, 'timeline'], day: [dayView, 'timeline'], find: [findView, 'find'], more: [moreView, 'more'], trash: [trashView], about: [aboutView],
};
let view = null, shownHash = null;
const scrolls = new Map();

function go(hash, replace = false) {
  if (hash === 'back') return history.back();
  if (hash === location.hash || (hash === '#/' && !location.hash)) return render();
  replace ? location.replace(hash) : (location.hash = hash);
}

async function render() {
  if (!S.set?.started) return;
  const hash = location.hash || '#/';
  const [, name = '', arg] = hash.split('/');
  const [make, tab] = ROUTES[name] || ROUTES[''];
  const same = hash === shownHash;
  if (!same) {
    if (shownHash !== null) scrolls.set(shownHash, scrollY);
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    if (view?.leave) await view.leave();
  } else if (name === 'edit') return; // never redraw under someone who is typing
  const y = same ? scrollY : scrolls.get(hash) || 0, old = view;
  shownHash = hash;
  const next = make.length > 1 ? make(arg && decodeURIComponent(arg), go) : make(go);
  view = next;
  const paint = () => {
    main.replaceChildren(next);
    document.body.dataset.view = name || 'home';
    tabs.hidden = !tab;
    tabs.querySelectorAll('a').forEach(a => a.toggleAttribute('aria-current', a.dataset.tab === tab));
    scrollTo(0, ['', 'chapter', 'timeline', 'find', 'more'].includes(name) || same ? y : 0);
  };
  if (same || !old || still() || document.hidden || next.querySelector('.turning, .beneath')) return paint();

  // A tapped photo grows into its page, and shrinks back into its place afterwards.
  const card = (root, id) => root.querySelector(`a.card[href="#/page/${id}"] .frame, a.tl-row[href="#/page/${id}"] .frame`), big = root => root.querySelector('.page .frame:not(.empty)');
  const open = name === 'page', back = (tab || name === 'chapter') && old.dataset.page, a = old.isConnected && (open ? card(old, arg) : back && big(old));
  const land = a && lift(a, open);
  paint();
  if (document.body.classList.contains('in-scene')) return;
  if (land) land(open ? big(next) : card(next, old.dataset.page));
  [...next.children].filter(el => !el.matches('.dock, .years, .find-bar')).slice(0, 8).forEach((el, i) =>
    el.animate({ opacity: [0, 1], transform: ['translateY(12px)', 'none'] }, { duration: 420, delay: i * 28, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'backwards' }));
}

// ---------- first time

const helloBook = cls => { const el = h('div.hello-book', { class: cls }, coverEl({ as: { title: 'Dear Days', line: '', photo: null } })); return el; };
const shareGlyph = () => h('span.glyph', null, icon('share'));
function installView() {
  return h('section.welcome', null,
    helloBook('little'),
    h('h1', null, 'First, put Dear Days on your home screen'),
    h('p', null, 'Do this before you add anything. Safari and the home screen app save separately, so pages added here won’t show up there.'),
    h('ol.steps', null,
      h('li', null, 'Tap the Share button ', shareGlyph(), ' in Safari. If you don’t see it, tap the three dots first.'),
      h('li', null, 'Scroll down and tap Add to Home Screen. You may need to tap View More.'),
      h('li', null, 'Leave Open as Web App switched on, if you see it, and tap Add.'),
      h('li', null, 'Close Safari and open Dear Days from your home screen, once with internet on.')),
    h('div.stack', null, h('button.quiet', { onclick: () => { sessionStorage.setItem('here', '1'); boot(); } }, 'Use it in Safari anyway')));
}

function welcomeView() {
  const begin = async sample => { await start(sample); paintCloth(); shownHash = view = null; location.hash = '#/'; await render(); firstLook(); };
  return h('section.welcome', null,
    helloBook(''),
    h('h1', null, 'A book for the days you want to keep'),
    h('ul.promises', null, FACTS.slice(0, 3).map(([ic, t, d]) => h('li', null, icon(ic), h('span', null, h('strong', null, t + '. '), d)))),
    h('div.stack', null,
      h('button.btn.primary', { onclick: () => pickBook() }, icon('load'), 'Load a book file'),
      h('p.hint', null, 'Someone sent you a book, or you have a backup. If your phone asks, tap Choose File.'),
      h('button.btn', { onclick: () => begin(true) }, 'Start a new book')));
}

// The opening shot plays in full once a day. After that the cover just settles in.
function firstLook() {
  if (view?.classList.contains('home')) {
    const grand = S.set.opened !== today();
    if (grand) { S.set.opened = today(); putSet().catch(() => {}); }
    launch(grand);
  }
}

// A book that was sent as a gift arrives wrapped.
addEventListener('gift', e => {
  paintCloth();
  history.replaceState(null, '', '#/');
  shownHash = '#/'; view = null;
  tabs.hidden = true;
  document.body.dataset.view = 'reveal';
  scrollTo(0, 0);
  S.set.opened = today();
  putSet().catch(() => {});
  const all = allPages().flatMap(p => p.photos), few = Math.min(5, all.length);
  main.replaceChildren(giftView({ sign: e.detail, onopen: scene => openCover(go, { ...scene, photos: Array.from({ length: few }, (_, i) => all[Math.floor(i * all.length / few)]) }) }));
});

async function boot() {
  try { await load(); } catch (e) {
    console.error(e);
    main.replaceChildren(h('section.welcome', null, h('h1', null, 'Dear Days can’t save here'), h('p', null, 'This browser is blocking saved data. If this is a private tab, open the link in a normal one.')));
    return;
  }
  paintCloth();
  if (isPhoneApple() && !isInstalled() && !sessionStorage.getItem('here')) { main.replaceChildren(installView()); return; }
  if (!S.set.started) {
    main.replaceChildren(welcomeView());
    return;
  }
  await render();
  firstLook();
  setTimeout(() => tidy().catch(() => {}), 4000);
}

// ---------- plumbing

const tab = (name, href, ic, label) => h('a', { href, data: { tab: name } }, icon(ic), h('span', null, label));
tabs.append(tab('home', '#/', 'book', 'Book'), tab('timeline', '#/timeline', 'time', 'Timeline'),
  h('button.add', { 'aria-label': 'Quick add a photo', onclick: () => quickAdd() }, icon('plus')),
  tab('find', '#/find', 'find', 'Find'), tab('more', '#/more', 'more', 'More'));

addEventListener('hashchange', render);
addEventListener('refresh', () => { if (S.set?.started) { paintCloth(); render(); } });
addEventListener('keydown', e => { if (!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !document.querySelector('dialog[open]')) view?.keys?.(e); });
onOtherWindow(async () => { if (document.body.dataset.view !== 'edit') { await load(); render(); } });

// Sheets and the search box sit above the keyboard.
const vv = window.visualViewport;
if (vv) {
  const fit = () => {
    const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', (kb > 80 ? kb : 0) + 'px');
    document.body.classList.toggle('typing', kb > 80);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
}

// A new day may have started while the app was asleep: envelopes and memories change.
let lastDay = new Date().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && new Date().toDateString() !== lastDay) { lastDay = new Date().toDateString(); if (S.set?.started) render(); }
});

if ('serviceWorker' in navigator && window.isSecureContext) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && had) toast('A newer Dear Days is ready.', 'Use it', () => w.postMessage('now')); });
    });
  }).catch(() => {});
  let once = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !once) { once = true; location.reload(); } });
}

await textures().catch(() => {});
await boot();
