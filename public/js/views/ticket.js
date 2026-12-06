// The repair ticket: everything we know about one fault, in the order people need it.
// Safety first, then what it is, then money, then what to do, then how to deal with the shop.

import { diyCost, laborRate, localizePrices, money, moneyRange, partsCost, region, REGIONS, shopCost } from '../cost.js';
import { faultById } from '../data/faults.js';
import { videoFor } from '../data/videos.js';
import { CONTEXTS, DRIVE_LABELS, URGENCY } from '../data/symptoms.js';
import { $, escapeHtml, listWithOr, state } from '../shared.js';

const bullets = (items) => `<ul class="dash-list">${items.map((item) => `<li>${escapeHtml(localizePrices(item))}</li>`).join('')}</ul>`;

/** Says what the prices assume, with a button to see the other country's. */
export function priceNote() {
  const here = region();
  const other = REGIONS[here.id === 'in' ? 'us' : 'in'];
  const labor = `with labor at ${money(here.labor.low)} to ${money(here.labor.high)} an hour`;
  const detail = here.id === 'in'
    ? `Rough prices for common cars in India, ${labor}. Authorized service centers and imported or luxury cars often cost more, and GST may be extra.`
    : `Rough US prices, ${labor}. European, luxury and heavy-duty vehicles often cost more.`;
  return `${detail} <button class="link-button" type="button" data-action="switch-region" data-region="${other.id}">Show prices ${other.where}</button>`;
}

export function stampHtml(fault, { unsure = false, mini = false, tag = 'p' } = {}) {
  const size = mini ? 'stamp-mini' : 'stamp';
  if (unsure) return `<${tag} class="${size} stamp-unsure">Not sure</${tag}>`;
  return `<${tag} class="${size} stamp-${fault.urgency}">${URGENCY[fault.urgency]}</${tag}>`;
}

/** Typical cost as range bars on one shared scale, with the numbers written beside them. */
export function costChart(fault, { quote = null, rate = laborRate() } = {}) {
  const shop = shopCost(fault, rate);
  if (!shop) return '<p>Nothing to pay for, based on this result.</p>';
  const diy = diyCost(fault);
  const top = Math.max(shop.high, quote ?? 0) * 1.04;
  const place = (value) => `${((100 * value) / top).toFixed(2)}%`;
  const row = (label, range, showQuote) => `
    <div class="cost-row">
      <p class="cost-label">${label}</p>
      <p class="cost-value">${moneyRange(range, { start: true })}</p>
      <div class="cost-track" aria-hidden="true">
        <span class="cost-range" style="left:${place(range.low)};width:calc(${place(range.high)} - ${place(range.low)})"></span>
        ${showQuote ? `<span class="cost-quote" style="left:${place(quote)}"></span>` : ''}
      </div>
    </div>`;
  return `
    <div class="cost-chart">
      ${row('At a shop', shop, quote !== null)}
      ${diy ? row('Parts, if you do it yourself', diy, false) : ''}
    </div>`;
}

function proPanel(fault) {
  const { pro } = fault;
  const labor = fault.noRepair
    ? ''
    : `<p class="when"><strong>Typical book time:</strong> ${fault.labor[0]} to ${fault.labor[1]} hours. <strong>Parts:</strong> ${moneyRange(partsCost(fault))}.</p>`;
  return `
    <section class="ticket-row ticket-row-3 pro-panel" aria-label="Details for mechanics">
      <div class="field">
        <p class="field-label">Sound signature</p>
        <p>${escapeHtml(pro.signature)}</p>
        ${labor}
      </div>
      <div class="field">
        <p class="field-label">How to confirm it</p>
        ${bullets(pro.tests)}
      </div>
      <div class="field">
        <p class="field-label">Codes that may set</p>
        ${pro.codes.length ? bullets(pro.codes) : '<p>None typically. This one is found by inspection.</p>'}
      </div>
    </section>`;
}

/** The plain-text version, for sending to a shop or a friend. */
export function summaryText(fault) {
  const shop = shopCost(fault);
  return [
    `${fault.name} (a possibility from Enginie, not a confirmed diagnosis)`,
    `Urgency: ${URGENCY[fault.urgency]}. ${DRIVE_LABELS[fault.drive]}.`,
    `What it sounds like: ${fault.sound}`,
    `What's probably happening: ${fault.plain}`,
    shop ? `Rough shop cost ${region().where}: ${moneyRange(shop)}.` : null,
    '',
    `What to tell the mechanic: ${fault.tellMechanic}`,
    '',
    'Questions to ask:',
    ...fault.ask.map((question) => `- ${question}`),
  ].filter((line) => line !== null).join('\n');
}

export function ticketHtml(fault, {
  label = 'Fault',
  unsure = false,
  note = '',
  afterRepair = false,
  extra = '',
  animate = true,
} = {}) {
  const heardWhen = listWithOr(fault.contexts.map((id) => CONTEXTS[id]));
  const confused = fault.confusedWith.filter(({ id }) => faultById(id));

  return `
    <article class="ticket ${animate ? 'ticket-print' : ''}" aria-labelledby="ticket-title">
      <header class="ticket-head">
        <div>
          <p class="field-label">${escapeHtml(label)}</p>
          <h2 id="ticket-title" tabindex="-1">${escapeHtml(fault.name)}</h2>
          ${note}
        </div>
        ${stampHtml(fault, { unsure })}
      </header>

      <section class="ticket-row drive-row drive-${fault.drive}" aria-label="Can I keep driving?">
        <div class="field">
          <p class="field-label">Can I keep driving?</p>
          <p class="drive-verdict">${DRIVE_LABELS[fault.drive]}</p>
          <p>${escapeHtml(fault.driveNote)}</p>
        </div>
        <div class="field">
          <p class="field-label">How long can it wait?</p>
          <p>${escapeHtml(fault.wait)}</p>
        </div>
      </section>

      ${afterRepair && fault.afterRepair ? `<p class="ticket-notice">${escapeHtml(fault.afterRepair)}</p>` : ''}

      <section class="ticket-row" aria-label="What it is">
        <div class="field">
          <p class="field-label">What it sounds like</p>
          <p>${escapeHtml(fault.sound)}</p>
          <p class="when">Usually heard when ${escapeHtml(heardWhen)}.</p>
        </div>
        <div class="field">
          <p class="field-label">What’s probably happening</p>
          <p>${escapeHtml(fault.plain)}</p>
        </div>
      </section>

      ${extra}

      <section class="ticket-row" aria-label="Cost">
        <div class="field">
          <p class="field-label">What it should cost</p>
          ${costChart(fault)}
          <p class="fine">${priceNote()} · <a href="#/help/quote">Check a quote you’ve been given</a></p>
        </div>
        <div class="field">
          <p class="field-label">Can I do it myself?</p>
          <p class="typed-value">${escapeHtml(fault.diy ?? 'Nothing to do')}</p>
          <p>${escapeHtml(localizePrices(fault.diyNote ?? ''))}</p>
          ${howToHtml(videoFor(fault.id))}
        </div>
      </section>

      <section class="ticket-row" aria-label="What to do next">
        <div class="field">
          <p class="field-label">Try this first</p>
          ${bullets(fault.firstChecks)}
        </div>
        <div class="field">
          <p class="field-label">If money’s tight</p>
          <p>${escapeHtml(localizePrices(fault.ifBroke))}</p>
        </div>
      </section>

      <section class="ticket-row" aria-label="At the shop">
        <div class="field">
          <p class="field-label">What to tell the mechanic</p>
          <blockquote class="say-this">${escapeHtml(fault.tellMechanic)}</blockquote>
          <button class="btn" type="button" data-action="copy-say" data-ink data-label="Copy this">Copy this</button>
        </div>
        <div class="field">
          <p class="field-label">Questions to ask</p>
          ${bullets(fault.ask)}
        </div>
      </section>

      <p class="ticket-watch"><strong>Watch out:</strong> ${escapeHtml(fault.watchOut)}</p>

      ${confused.length ? `
        <section class="ticket-block" aria-label="Easy to confuse with">
          <p class="field-label">Easy to confuse with</p>
          <ul class="confused-list">
            ${confused.map(({ id, tell }) => `
              <li>
                <a class="confused-name" href="#/fault/${id}">${escapeHtml(faultById(id).name)}</a>
                <span>${escapeHtml(tell)}</span>
              </li>`).join('')}
          </ul>
        </section>` : ''}

      ${state.mechanicMode ? proPanel(fault) : ''}
      <div class="mechanic-switch">
        <button class="btn" type="button" data-action="toggle-mechanic" aria-expanded="${state.mechanicMode}">${state.mechanicMode ? 'Hide mechanic details' : 'Show mechanic details'}</button>
        ${state.mechanicMode ? '' : '<p>Test steps, fault codes, parts prices and labor hours, for mechanics.</p>'}
      </div>

      <div class="ticket-actions">
        <button class="btn" type="button" data-action="copy-summary" data-ink data-label="Copy summary">Copy summary</button>
        <button class="btn" type="button" data-action="print" data-ink>Print or save as PDF</button>
        <button class="btn" type="button" data-action="share" data-ink data-label="Share this fault">Share this fault</button>
      </div>
    </article>`;
}

async function copyText(button, text) {
  let done = false;
  try {
    await navigator.clipboard.writeText(text);
    done = true;
  } catch {
    // The clipboard can be blocked. This older method still works in most of those cases.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.className = 'visually-hidden';
    document.body.append(area);
    area.select();
    try {
      done = document.execCommand('copy');
    } catch {
      done = false;
    }
    area.remove();
  }
  button.textContent = done ? 'Copied' : 'Couldn’t copy. Select the text instead.';
  setTimeout(() => { button.textContent = button.dataset.label; }, 2200);
}

/**
 * A how-to video for simple fixes. It starts as a plain button, so nothing is fetched from YouTube
 * until someone taps it; then the player loads in its place from youtube-nocookie.com.
 */
function howToHtml(video) {
  if (!video) return '';
  const more = `https://www.youtube.com/results?search_query=${encodeURIComponent(video.search)}`;
  return `
    <div class="howto">
      <button class="howto-play" type="button" data-action="play-video" data-video="${escapeHtml(video.id)}" data-title="${escapeHtml(video.title)}">
        <span class="howto-icon" aria-hidden="true"></span>
        <span class="howto-text">
          <strong>Watch how: ${escapeHtml(video.label)}</strong>
          <span>${escapeHtml(video.channel)} · ${escapeHtml(video.length)} · plays from YouTube</span>
        </span>
      </button>
      <a class="howto-more" href="${escapeHtml(more)}" target="_blank" rel="noopener">More videos on YouTube</a>
    </div>`;
}

function playVideo(button) {
  const box = button.closest('.howto');
  if (!navigator.onLine) {
    button.querySelector('.howto-text span').textContent = 'You’re offline. The video needs an internet connection.';
    return;
  }
  const frame = document.createElement('div');
  frame.className = 'howto-frame';
  const player = document.createElement('iframe');
  player.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(button.dataset.video)}?autoplay=1&rel=0&playsinline=1`;
  player.title = button.dataset.title;
  player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  player.allowFullscreen = true;
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.append(player);
  button.replaceWith(frame);
  box.classList.add('is-playing');
}

// Two side-by-side boxes whose heights differ by more than this leave an empty space worth avoiding.
const UNEVEN = 110;

/**
 * When one side of a two-column row is much longer than the other, the row's text flows on into the
 * second column like a newspaper, so there's no empty box beside the short side. Heights are always
 * measured in the plain two-column layout, so the choice doesn't flip back and forth.
 */
function balanceRows(ticket) {
  for (const row of ticket.querySelectorAll('.ticket-row:not(.ticket-row-3):not(.drive-row)')) {
    row.classList.remove('is-flow');
    let flow = false;
    // A box that's still empty (saved recordings load a moment later) isn't uneven, just not ready.
    const ready = row.children.length === 2 && [...row.children].every((field) => field.childElementCount);
    if (ready && getComputedStyle(row).gridTemplateColumns.split(' ').length === 2) {
      row.style.alignItems = 'start';
      const [left, right] = row.children;
      const taller = left.offsetHeight > right.offsetHeight ? left : right;
      const gap = Math.abs(left.offsetHeight - right.offsetHeight);
      row.style.alignItems = '';
      // Only a list can carry on into the next column, so it only helps when the longer side has one.
      flow = gap > UNEVEN && Boolean(taller.querySelector('ul'));
    }
    row.classList.toggle('is-flow', flow);
  }
}

/** Connects a ticket's buttons. Returns a function that disconnects them. */
export function wireTicket(root, fault) {
  const ticket = root.querySelector('.ticket');
  let frame = 0;
  const rebalance = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => balanceRows(ticket));
  };
  // Widths change when the window does, and heights when fonts arrive, a video opens or saved
  // recordings load, so watch every box rather than guess.
  const watcher = new ResizeObserver(rebalance);
  if (ticket) {
    balanceRows(ticket);
    for (const field of ticket.querySelectorAll('.ticket-row .field')) watcher.observe(field);
  }

  const onClick = async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action } = button.dataset;
    if (action === 'play-video') {
      playVideo(button);
    } else if (action === 'copy-say') {
      copyText(button, fault.tellMechanic);
    } else if (action === 'copy-summary') {
      copyText(button, summaryText(fault));
    } else if (action === 'print') {
      print();
    } else if (action === 'share') {
      const url = `${location.origin}${location.pathname}#/fault/${fault.id}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: `${fault.name}: Enginie`, text: fault.sound, url });
        } catch {
          // They closed the share sheet, so there's nothing to do.
        }
      } else {
        copyText(button, url);
      }
    }
  };
  root.addEventListener('click', onClick);
  return () => {
    root.removeEventListener('click', onClick);
    watcher.disconnect();
    cancelAnimationFrame(frame);
  };
}

export const focusTicket = (root) => $('#ticket-title', root)?.focus({ preventScroll: true });
