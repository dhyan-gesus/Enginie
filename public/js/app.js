// The site shell: page routing, and the parts that live on every page.

import { region, REGIONS, setRegion } from './cost.js';
import { autoEnhance, closeOpenDropdown } from './dropdown.js';
import { reducedMotion, startInkPress, swapView } from './motion.js';
import { $, $$, state, writePreference } from './shared.js';
import { renderAbout } from './views/about.js';
import { renderEngines } from './views/engines.js';
import { renderHelp } from './views/help.js';
import { renderHome } from './views/home.js';
import { renderFault, renderLibrary } from './views/library.js';

const main = $('#main');
let cleanup = null;
let keepScroll = false; // Set when the page redraws in place, such as after switching prices

const ROUTES = [
  { match: /^#?\/?$/, title: 'Enginie: what’s that noise?', nav: 'home', render: () => renderHome(main) },
  { match: /^#\/faults$/, title: 'Sound database: Enginie', nav: 'faults', render: () => renderLibrary(main) },
  { match: /^#\/fault\/([\w-]+)$/, title: 'Fault: Enginie', nav: 'faults', render: (id) => renderFault(main, id) },
  { match: /^#\/engines$/, title: 'Why engines sound different: Enginie', nav: 'engines', render: () => renderEngines(main) },
  { match: /^#\/help(?:\/([\w-]+))?$/, title: 'Dealing with the shop: Enginie', nav: 'help', render: (section) => renderHelp(main, section) },
  { match: /^#\/about$/, title: 'How far you can trust this: Enginie', nav: 'about', render: () => renderAbout(main) },
];

function route() {
  const found = ROUTES.map((candidate) => ({ candidate, result: candidate.match.exec(location.hash) }))
    .find(({ result }) => result);
  const { candidate, result } = found ?? { candidate: ROUTES[0], result: [] };

  closeOpenDropdown();
  swapView(() => {
    cleanup?.();
    document.title = candidate.title;
    cleanup = candidate.render(result[1]) ?? null;
    $$('[data-nav]').forEach((link) => {
      if (link.dataset.nav === candidate.nav) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    closeMenu();
    if (!keepScroll && !(candidate.nav === 'help' && result[1])) window.scrollTo(0, 0);
    keepScroll = false;
  });
}

/* ---------- Mechanic details ---------- */

// Test steps, fault codes and labor hours. Fault pages have a button to show or hide them, and
// "I'm a mechanic" on the home page turns them on.
function setMechanicMode(on) {
  state.mechanicMode = on;
  writePreference('enginie-mechanic', on ? 'on' : null);
}

document.addEventListener('click', (event) => {
  if (event.target.closest('[data-action="toggle-mechanic"]')) {
    setMechanicMode(!state.mechanicMode);
    keepScroll = true;
    route();
    return;
  }
  if (!event.target.closest('[data-action="mechanic"]')) return;
  setMechanicMode(true);
  if (location.hash === '#/faults') route();
  else location.hash = '#/faults';
});

/* ---------- Prices: India or the US ---------- */

const regionToggle = $('#region-toggle');

function showRegion() {
  const here = region();
  const other = REGIONS[here.id === 'in' ? 'us' : 'in'];
  regionToggle.textContent = `Prices: ${here.name} ${here.symbol}`;
  regionToggle.setAttribute('aria-label', `Prices ${here.where}. Switch to prices ${other.where}`);
}

function switchRegion(id = region().id === 'in' ? 'us' : 'in') {
  setRegion(id);
  showRegion();
  // Stay put: they switched to read the prices in front of them.
  keepScroll = true;
  route();
}

regionToggle.addEventListener('click', () => switchRegion());
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action="switch-region"]');
  if (button) switchRegion(button.dataset.region);
});

/* ---------- Menu on small screens ---------- */

const menuButton = $('#menu-button');
const menu = $('#site-menu');

function closeMenu() {
  menu.classList.remove('is-open');
  menuButton.setAttribute('aria-expanded', 'false');
}

menuButton.addEventListener('click', () => {
  const open = menu.classList.toggle('is-open');
  menuButton.setAttribute('aria-expanded', String(open));
});

/* ---------- Offline support ---------- */

// Keeps the site working in a garage with no signal, or if the server goes away mid-visit.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      // The site works fine without it, just not offline.
    });
  });
}

/* ---------- No install prompt ---------- */

// Enginie has its own app in the Play Store, so the browser's "Install app" offer stays hidden.
addEventListener('beforeinstallprompt', (event) => event.preventDefault());

document.documentElement.classList.toggle('reduced', reducedMotion());
showRegion();
startInkPress();
autoEnhance(main);
addEventListener('hashchange', route);
route();
