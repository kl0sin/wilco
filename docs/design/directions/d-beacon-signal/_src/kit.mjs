// Small HTML helpers shared by the page sources (build time only).
export const use = (id, w = 14, h = w, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} width="${w}" height="${h}" aria-hidden="true"><use href="#${id}"/></svg>`;
export const icon = (id, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
export const key = k => { const [p, n] = k.split('-'); return `<span class="key">${p}-<b>${n}</b></span>`; };
export const kbd = (...ks) => ks.map(k => `<span class="kbd${/^[⌘⇧⌥↵↑↓←→]$/.test(k) ? ' sym' : ''}">${k}</span>`).join('');
export const STATUS = { todo: 'To do', progress: 'In progress', review: 'Code review', readyqa: 'Ready for QA', inqa: 'In QA', done: 'Done' };
export const TYPE = { bug: 'Bug', task: 'Task', story: 'Story' };
export const PRI = { highest: 'Highest', high: 'High', med: 'Medium', low: 'Low' };
export const PEOPLE = { anna: 'Anna K.', piotr: 'Piotr', jan: 'Jan S.', tom: 'Tom R.', none: 'Nobody' };
export const labels = ls => ls && ls.length ? `<div class="labels">${ls.map(l => `<span class="label">${l}</span>`).join('')}</div>` : '';

// A board card. The whole card is the drag handle; the title link never starts a native drag.
export const card = c => `<article class="card item" tabindex="0" data-key="${c.k}" aria-label="${c.k}, ${c.t}">
  <div class="ct">${use('y-' + c.y, 14, 14, 'ty')}${key(c.k)}<span class="grow"></span>${use('p-' + c.p, 14, 14, 'pr')}<span class="size">${c.s}</span><span class="face" title="${PEOPLE[c.f]}">${use('f-' + c.f, 22)}</span></div>
  <h3><a href="issue.html" draggable="false">${c.t}</a></h3>
  ${labels(c.l)}
  <div class="cf"><span class="when">${c.w}</span></div>
</article>`;
