// The fidelity test. Runs the corpus and the editor code that live in prototype.html (between "BEGIN shared" and "END shared", and the JSON in <script id="corpus">) through a real Tiptap Editor in Node with jsdom.
// Run: in a scratch folder, `npm i jsdom marked@18.2.1 @tiptap/core@3.35.0 @tiptap/pm@3.35.0 @tiptap/starter-kit@3.35.0 @tiptap/extension-paragraph@3.35.0 @tiptap/markdown@3.35.0 @tiptap/extension-list@3.35.0 @tiptap/extension-table@3.35.0 @tiptap/extension-image@3.35.0`, then `node /path/to/roundtrip.mjs [prototype.html] [--json out.json]` from that folder.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const page = resolve(args.find((a) => a.endsWith('.html')) ?? join(dirname(fileURLToPath(import.meta.url)), 'prototype.html'))
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null

// Packages resolve from the folder the script is run in, not the repo.
const require = createRequire(join(process.cwd(), 'noop.js'))
const load = async (name) => require(name)

const { JSDOM } = await load('jsdom')
const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'Node', 'HTMLElement', 'Element', 'DOMParser', 'getComputedStyle', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'Text', 'DocumentFragment', 'ClipboardEvent', 'DataTransfer'])
  if (dom.window[key] !== undefined) Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
dom.window.document.getSelection ??= () => null
dom.window.Element.prototype.getClientRects ??= () => []
dom.window.Range && (dom.window.Range.prototype.getClientRects = () => [], dom.window.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }))

const html = readFileSync(page, 'utf8')
const shared = html.match(/\/\/ BEGIN shared[\s\S]*\/\/ END shared/)?.[0]
const corpus = JSON.parse(html.match(/<script type="application\/json" id="corpus">([\s\S]*?)<\/script>/)[1])
if (!shared) throw new Error('No shared block in ' + page)
const core = await import('data:text/javascript;base64,' + Buffer.from(shared).toString('base64'))

const tiptap = await load('@tiptap/core')
const { TaskList, TaskItem } = await load('@tiptap/extension-list')
const d = {
  ...tiptap,
  document: dom.window.document,
  StarterKit: (await load('@tiptap/starter-kit')).StarterKit,
  Paragraph: (await load('@tiptap/extension-paragraph')).Paragraph,
  Markdown: process.env.MARKED18 ? (await load('@tiptap/markdown')).Markdown.configure({ marked: (await load('marked')).marked }) : (await load('@tiptap/markdown')).Markdown,
  TaskList,
  TaskItem,
  TableKit: (await load('@tiptap/extension-table')).TableKit,
  Image: (await load('@tiptap/extension-image')).Image,
  marked18: new (await load('marked')).Marked(),
}

const rows = corpus.map(([name, md]) => {
  try {
    return { name, ...core.measure(d, md) }
  } catch (e) {
    return { name, error: String(e?.stack || e).replace(/data:text\/javascript;base64,[^:)]+/g, 'shared').split('\n').slice(0, 4).join(' ') }
  }
})
const count = (key, v) => rows.filter((r) => r[key]?.verdict === v).length
console.log(`${rows.length} documents`)
for (const [label, key] of [['Tiptap alone', 'plain'], ['opaque blocks, re-write everything', 'rawPlain'], ['opaque blocks + keep untouched (no edit)', 'rawKeep']])
  console.log(`${label.padEnd(42)} identical ${count(key, 'identical')}  cosmetic ${count(key, 'cosmetic')}  changed ${count(key, 'changed')}`)
console.log('no edit: "keep untouched" is identical by construction (every block is written from its raw text)')
for (const where of core.EDITS) {
  const tally = (k) => { const has = rows.filter((r) => r.edits?.[where]?.[k] != null); return `${has.filter((r) => r.edits[where][k] === 0).length}/${has.length}` }
  console.log(`edit in ${where.padEnd(15)} no other line changed: Tiptap alone ${tally('plain').padEnd(6)} recommended save ${tally('keep')}`)
}
console.log(`second round trip is a fixed point: ${rows.filter((r) => r.idempotent).length}/${rows.length} (not: ${rows.filter((r) => !r.idempotent && !r.error).map((r) => r.name).join('; ')})`)
for (const r of rows) {
  if (r.error) { console.log(`ERROR  ${r.name}: ${r.error}`); continue }
  const churn = Object.entries(r.edits).filter(([, v]) => v.keep).map(([w, v]) => `${w}: ${v.keep}`).join(', ')
  console.log(`${r.plain.verdict.toUpperCase().padEnd(9)} ${r.name}${r.plain.kinds.length ? ' — ' + r.plain.kinds.join(', ') : ''}${r.plain.detail ? ` — ${JSON.stringify(r.plain.detail.before)} → ${JSON.stringify(r.plain.detail.after)}` : ''}${r.keptBlocks ? ` [kept as source: ${r.keptBlocks}]` : ''}${r.rawPlain.verdict === 'changed' ? ' [opaque, re-written: changed]' : ''}${churn ? ` [recommended save, churn: ${churn}]` : ''}`)
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(rows, null, 1))
