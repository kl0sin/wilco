import { use, icon, kbd } from './kit.mjs';
import { readingCss, gridOverlay, gridSwitch, gridJs } from './issue.mjs';

const tab = (ic, name, cur) => `<a href="#" class="tab"${cur ? ' aria-current="page"' : ''}>${icon(ic)}${name}</a>`;

export default {
  title: 'Fleet settings',
  nav: 'settings',
  css: readingCss + `
h1.title{margin:0;font-size:44px;line-height:46px}
.lead{margin:6px 0 0;color:var(--text3);font-size:14px}
.tabs{display:flex;gap:4px;margin-top:20px;box-shadow:inset 0 -1px 0 var(--hair2)}
.tab{position:relative;display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 10px;color:var(--text2);font-weight:500;border-radius:8px 8px 0 0;transition:color .12s,background-color .12s}
.tab .i{width:14px;height:14px;color:var(--text3)}
.tab:hover{color:var(--text);background:var(--hover)}
.tab[aria-current]{color:var(--text);font-weight:650}
.tab[aria-current] .i{color:var(--text)}
.tab[aria-current]::after{content:"";position:absolute;left:8px;right:8px;bottom:0;height:2px;border-radius:2px 2px 0 0;background:var(--ink)}
form{margin-top:8px}
.field{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));column-gap:24px;padding:20px 0;box-shadow:inset 0 -1px 0 var(--hair)}
.field > div:first-child{grid-column:1/4}
.field > div:last-child{grid-column:4/9}
.field > div:first-child b{display:block;font-weight:650;line-height:20px}
.field > div:first-child p{margin:4px 0 0;color:var(--text3);font-size:13px;line-height:18px}
.inp{display:flex;align-items:center;height:38px;padding:0 12px;border-radius:9px;background:var(--field);box-shadow:inset 0 0 0 1px var(--control);font-size:14px;width:100%;border:0;outline:0;transition:box-shadow .12s}
.inp:hover{box-shadow:inset 0 0 0 1px var(--text2)}
.inp:focus{box-shadow:inset 0 0 0 1.5px var(--focus),0 0 0 3px color-mix(in srgb,var(--focus) 20%,transparent)}
textarea.inp{height:auto;min-height:92px;padding:10px 12px;line-height:22px;resize:vertical;font-family:inherit}
.keyrow{display:flex;align-items:center;gap:12px}
.keyrow .inp{width:120px;font-family:'Martian Mono',monospace;font-stretch:87.5%;font-weight:700;letter-spacing:.02em;color:var(--text2);background:var(--lane);box-shadow:inset 0 0 0 1px var(--hair2)}
.keyrow small{color:var(--text3);font-size:12.5px;line-height:17px}
.opts{display:grid;gap:8px}
.opt{display:grid;grid-template-columns:18px 1fr;gap:12px;padding:12px 14px;border-radius:11px;box-shadow:inset 0 0 0 1px var(--hair2);cursor:pointer;transition:box-shadow .12s,background-color .12s}
.opt:hover{box-shadow:inset 0 0 0 1px var(--control)}
.opt b{display:block;font-weight:600}
.opt small{display:block;color:var(--text3);font-size:13px;line-height:18px;margin-top:2px}
.opt input{appearance:none;width:18px;height:18px;margin:1px 0 0;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--control);cursor:pointer}
.opt input:checked{box-shadow:inset 0 0 0 5px var(--ink)}
.opt:has(input:checked){background:var(--card);box-shadow:inset 0 0 0 1.5px var(--ink)}
.tilepick{display:flex;align-items:center;gap:10px}
.tilepick button{border-radius:12px;padding:2px;box-shadow:0 0 0 1px transparent}
.tilepick button[aria-pressed=true]{box-shadow:0 0 0 2px var(--ink)}
.save{display:flex;align-items:center;gap:12px;padding:18px 0 4px}
.save .note{color:var(--text3);font-size:12.5px}
.danger{margin-top:40px;padding:18px 20px;border-radius:14px;box-shadow:inset 0 0 0 1px var(--hair2);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center}
.danger b{display:block;font-weight:650}
.danger p{margin:4px 0 0;color:var(--text3);font-size:13px;line-height:19px;max-width:56ch}
.preview-card{padding:16px 16px 14px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--hair);background:var(--sheet);margin:4px 4px 8px}
.pc-top{display:flex;align-items:center;gap:12px}
.pc-top b{display:block;font-size:15px;font-weight:650}
.pc-top small{display:block;color:var(--text3);font-size:12.5px}
.preview-card p{margin:12px 0 0;font-size:13.5px;line-height:20px;color:var(--text2)}
.pc-meta{display:flex;align-items:center;gap:8px;margin-top:12px;padding-top:12px;box-shadow:inset 0 1px 0 var(--hair);font-size:12.5px;color:var(--text3)}
.pc-meta .i{width:14px;height:14px}
.side-panel .foot{padding-top:4px}
`,
  body: `<main class="sheet gridon" id="sheet">
  <div class="topbar">
    <nav class="crumbs" aria-label="Breadcrumb">${use('t-flt', 20)}<a href="#">Fleet</a>${icon('right')}<span>Settings</span></nav>
    <span class="grow"></span>
    <span class="pager">${kbd('G', 'S')}&nbsp;opens settings from anywhere</span>
  </div>
  <div class="read">
    ${gridOverlay('Reading, 8 columns, flexes up to 744', 'Side panel, fixed 360')}
    <div class="main">
      <h1 class="title display">Fleet settings</h1>
      <p class="lead">Changes here apply to everyone working in Fleet.</p>
      <nav class="tabs" aria-label="Settings sections">
        ${tab('settings', 'General', true)}${tab('types', 'Issue types')}${tab('s-dummy', 'Statuses').replace(icon('s-dummy'), use('s-review'))}${tab('flow', 'Workflow')}${tab('fields', 'Fields')}${tab('history', 'Changes')}
      </nav>
      <form onsubmit="return false">
        <div class="field"><div><b>Name</b><p>Shown in the sidebar, on the board and in links.</p></div><div><input class="inp" value="Fleet" aria-label="Name"></div></div>
        <div class="field"><div><b>Key</b><p>The prefix of every issue key.</p></div><div class="keyrow"><input class="inp" value="FLT" readonly aria-label="Key"><small>Keys stay the same once issues exist, so old links keep working.</small></div></div>
        <div class="field"><div><b>Tile</b><p>How Fleet looks in lists and the switcher.</p></div><div class="tilepick" role="group" aria-label="Tile">
          <button type="button" aria-pressed="true" title="Pink">${use('t-flt', 36)}</button><button type="button" aria-pressed="false" title="Blue">${use('t-hrb', 36).replace('#t-hrb', '#t-hrb')}</button><button type="button" aria-pressed="false" title="Green">${use('t-dpt', 36)}</button><button type="button" aria-pressed="false" title="Orange">${use('t-yrd', 36)}</button></div></div>
        <div class="field"><div><b>Description</b><p>One or two lines on what the project is for. Markdown works.</p></div><div><textarea class="inp" aria-label="Description">The driver app and the dispatch screens for the van fleet: routes, stops, proof of delivery and fuel cards.</textarea></div></div>
        <div class="field"><div><b>Who can see it</b><p>Members can always see and change issues.</p></div><div class="opts">
          <label class="opt"><input type="radio" name="vis" checked><span><b>Everyone in the organisation</b><small>Anyone signed in can read issues and comment.</small></span></label>
          <label class="opt"><input type="radio" name="vis"><span><b>Only members</b><small>People outside Fleet do not see it in lists or search.</small></span></label>
        </div></div>
        <div class="save"><button class="btn primary" type="submit">Save changes${kbd('⌘', '↵')}</button><span class="note">Every change is kept under Changes, with who made it.</span></div>
      </form>
      <section class="danger" aria-label="Archive">
        <div><b>Archive Fleet</b><p>The board and backlog close and Fleet leaves the switcher. Issues, links and history stay, and you can bring it back from Projects.</p></div>
        <button class="btn quiet" type="button">${icon('archive')}Archive Fleet</button>
      </section>
    </div>
    <aside class="panel side-panel" aria-label="Preview">
      <h2>How others see it</h2>
      <div class="preview-card">
        <div class="pc-top">${use('t-flt', 40)}<div><b>Fleet</b><small><span class="key" style="font-size:11.5px">FLT</span></small></div></div>
        <p>The driver app and the dispatch screens for the van fleet: routes, stops, proof of delivery and fuel cards.</p>
        <div class="pc-meta">${icon('eye')}<span>Everyone in the organisation</span></div>
      </div>
      <div class="dsep"></div>
      ${['Members', 'Issue types', 'Workflow'].map((n, i) => `<button class="prop" type="button"><span>${n}</span><span class="v">${[
        `<span class="faces" style="padding-left:2px">${['anna', 'piotr', 'jan', 'tom'].map(f => use('f-' + f, 22)).join('')}</span>`,
        `${use('y-bug')}${use('y-task')}${use('y-story')}<small>Bug, Task, Story</small>`,
        `${use('s-todo')}${use('s-progress')}${use('s-review')}${use('s-readyqa')}${use('s-inqa')}${use('s-done')}`][i]}</span>${icon('right', 'i i-s')}</button>`).join('')}
      <div class="foot">The preview updates as you type.</div>
    </aside>
  </div>
</main>
${gridSwitch}`,
  js: gridJs + `
const nameIn = document.querySelector('input[aria-label=Name]'), descIn = document.querySelector('textarea[aria-label=Description]');
nameIn.addEventListener('input', () => document.querySelector('.pc-top b').textContent = nameIn.value || 'Untitled');
descIn.addEventListener('input', () => document.querySelector('.preview-card p').textContent = descIn.value);
document.querySelectorAll('input[name=vis]').forEach((r, i) => r.addEventListener('change', () => document.querySelector('.pc-meta span').textContent = i ? 'Only members' : 'Everyone in the organisation'));
`,
};
