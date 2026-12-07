// Search in the docs, ranked by the app's own scorer (help-search.js is packages/contracts/src/help-search.ts with its types stripped), so the site, the app's help, ⌘K and the MCP tool search_help put the same pages first for the same words.
import { searchHelp } from './help-search.js';
import pages from './search-index.js';

const input = document.querySelector('.search input');
const list = document.querySelector('.rail .places-wrap');
const out = document.querySelector('.rail .results');
const base = document.body.dataset.root || '';
const esc = (t) =>
  t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// The app's categories have no place for Run it yourself, so those pages are ranked apart and come after a guide page of the same score (the sort is stable).
const guide = pages.filter((p) => p.category !== 'self-host');
const host = pages.filter((p) => p.category === 'self-host');
const search = (query) =>
  [...searchHelp(guide, query), ...searchHelp(host, query)].sort((a, b) => b.score - a.score);

function run() {
  const q = input.value.trim();
  list.hidden = q !== '';
  out.hidden = q === '';
  if (!q) return (out.innerHTML = '');
  const found = search(q).slice(0, 12);
  out.innerHTML = found.length
    ? found
        .map(
          ({ page }) =>
            `<li><a href="${base}${page.href}">${esc(page.title)}<small>${esc(page.summary)}</small></a></li>`,
        )
        .join('')
    : `<li class="none">No page matches “${esc(q)}”.</li>`;
}

if (input && out) {
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') out.querySelector('a')?.click();
    if (e.key === 'Escape') {
      input.value = '';
      run();
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      out.querySelector('a')?.focus();
    }
  });
  out.addEventListener('keydown', (e) => {
    const links = [...out.querySelectorAll('a')];
    const at = links.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' && at < links.length - 1) {
      e.preventDefault();
      links[at + 1].focus();
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      (at > 0 ? links[at - 1] : input).focus();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      input.focus();
    }
  });
}
