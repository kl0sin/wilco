# Description editor spike

- `prototype.html`: open it in a browser, by double-click or over http (it loads Tiptap from esm.sh, so it needs the network). Both contexts, the live "Stored as Markdown" panels and the corpus table.
- `roundtrip.mjs`: the fidelity test. In a scratch folder outside the repo run `npm i jsdom marked@18.2.1 @tiptap/core@3.35.0 @tiptap/pm@3.35.0 @tiptap/starter-kit@3.35.0 @tiptap/extension-paragraph@3.35.0 @tiptap/markdown@3.35.0 @tiptap/extension-list@3.35.0 @tiptap/extension-table@3.35.0 @tiptap/extension-image@3.35.0`, then `node <this folder>/roundtrip.mjs [--json out.json]` from that scratch folder. It runs the editor code and corpus embedded in `prototype.html` (between `BEGIN shared` and `END shared`), so the page and the test cannot drift. `MARKED18=1` runs Tiptap on marked 18.2.1 instead of its own 17.
- `FINDINGS.md`: results, risks, decisions, recommendation (handed to the controller as text; write it here from that hand-off).
