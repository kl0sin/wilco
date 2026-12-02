// Keeps the contracts' MCP schemas and zod out of the initial bundle (docs/design/design-system.md 12, C1-I3).
// Eager code never imports the package's index: esbuild puts every module the index re-exports into the chunk that reaches it, so one eager import of the index adds mcp.js, issues.js, projects.js and tokens.js to main (+4.75 kB).
// Eager code loads even @wilco/contracts/access and /health with import() where it parses an answer: a static import puts zod in main (+50 kB, measured in M7 web part 2).
// The description editor (Tiptap and ProseMirror, about 500 kB) loads only when someone edits a description (design 2026-11-24): its marker is a class name ProseMirror's view sets.
// The command menu (design 2026-11-24) loads only when someone opens it: the eager launcher imports it with import(), and its marker is the panel's root class.
// The links section (links design "Architecture in the web app") lives in the issue page's lazy chunk, with the page's container (issue-work.ts, which a preview will share): its marker is the section's host class.
// The epic section (epics design, "The web: the epic page") loads with @defer on an epic's page only: its marker is its host class, and it must be in neither main nor the issue page's own chunk (the links section's, issue-work.ts's), or a standard issue's page would carry it.
// The Ideas board (ideas design, "Constraints") is its own route chunk: its marker is the page's host class, and only the shell's share (the sidebar's entry, the session's ideasBoard) is eager.
// An idea's sections (ideas design, "The web: the idea's page") load with @defer on an idea's page only: their marker is the idea head's host class, in neither main nor the issue page's own chunk, so a delivery project's page never carries them.
// The issue preview (issue preview design, "Constraints") loads with @defer in each view that opens it: its marker is the frame's host class, and only the opener's small gesture file may be eager to a view, never in main.
// A person's click setting (issue preview design, "The click setting") is read only by lazy code (the openers' gesture, the frame's head, the command menu): its marker is its storage key's prefix.
// For you (For you design, "Constraints") is its own route chunk: its marker is the page's host class, and only the shell's share (the row, its glyph and the slim button) is eager: the mark, the changed mark and the probe come with `@defer` (`shell/for-you-mark.ts`).
// The @ picker (For you design, "Constraints") lives in the description editor's chunk only: its marker is the picker's host class, and every chunk holding it holds the editor's own host class too, so neither main nor a view's chunk carries it.
// The issue's Code section (code-and-releases design, "The Code section") loads with @defer on a delivery project's issue page only, as the epic section does: its marker is its host class, in neither main nor the issue page's own chunk.
// The markers are searchIssuesInput's year-0000 pattern in mcp.ts, zod's own type name, ProseMirror's class, the command panel's class and the links section's class. Each must be in some chunk and main must exist, or the check proves nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MARKER = '(?!0000)';
export const ZOD_MARKER = '$ZodType';
export const EDITOR_MARKER = 'ProseMirror-hideselection';
export const COMMAND_MARKER = 'wl-command-menu';
export const LINKS_MARKER = 'wl-links-section';
export const EPIC_MARKER = 'wl-epic-section';
export const IDEAS_MARKER = 'wl-ideas-page';
export const IDEA_SECTIONS_MARKER = 'wl-idea-sections';
export const PREVIEW_MARKER = 'wl-issue-preview';
export const CLICK_MARKER = 'wilco.click:';
export const FOR_YOU_MARKER = 'wl-for-you';
export const MENTION_PICKER_MARKER = 'wl-mention-picker';
export const EDITOR_HOST_MARKER = 'wl-editor-body';
export const CODE_MARKER = 'wl-code-section';

/** Returns null when the build is fine, otherwise the reason it is not. */
export function checkInitialBundle(dir) {
  let names;
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.js'));
  } catch {
    names = [];
  }
  const main = names.filter((name) => /^main-.*\.js$/.test(name));
  if (main.length === 0) return `no main-*.js in ${dir}: update this check`;
  const text = (name) => readFileSync(join(dir, name), 'utf8');
  for (const marker of [
    MARKER,
    ZOD_MARKER,
    EDITOR_MARKER,
    COMMAND_MARKER,
    LINKS_MARKER,
    EPIC_MARKER,
    IDEAS_MARKER,
    IDEA_SECTIONS_MARKER,
    PREVIEW_MARKER,
    CLICK_MARKER,
    FOR_YOU_MARKER,
    MENTION_PICKER_MARKER,
    CODE_MARKER,
  ])
    if (!names.some((name) => text(name).includes(marker)))
      return `the marker ${marker} is in no chunk: update this check`;
  if (main.some((name) => text(name).includes(MARKER)))
    return 'the contracts index is in the initial bundle: eager code imports @wilco/contracts/access or /health, or add a subpath export for the module it needs';
  if (main.some((name) => text(name).includes(ZOD_MARKER)))
    return 'zod is in the initial bundle: eager code loads its schemas with import() where it parses an answer (session.client.ts)';
  if (main.some((name) => text(name).includes(EDITOR_MARKER)))
    return 'the description editor is in the initial bundle: only description-field.ts loads it, with import()';
  if (main.some((name) => text(name).includes(COMMAND_MARKER)))
    return 'the command menu is in the initial bundle: only the launcher loads it, with import()';
  if (main.some((name) => text(name).includes(LINKS_MARKER)))
    return 'the links section is in the initial bundle: only the lazy issue page imports it';
  if (main.some((name) => text(name).includes(EPIC_MARKER)))
    return 'the epic section is in the initial bundle: only the issue page loads it, with @defer';
  if (main.some((name) => text(name).includes(IDEAS_MARKER)))
    return 'the Ideas page is in the initial bundle: only the router loads it, with import() in app.routes.ts';
  if (names.some((name) => text(name).includes(EPIC_MARKER) && text(name).includes(LINKS_MARKER)))
    return "the epic section is in the issue page's own chunk: the page refers to it outside its @defer block";
  if (main.some((name) => text(name).includes(PREVIEW_MARKER)))
    return 'the issue preview is in the initial bundle: only the views load it, with @defer';
  if (main.some((name) => text(name).includes(CLICK_MARKER)))
    return 'the click setting is in the initial bundle: only lazy code imports session/click-choice.ts';
  if (main.some((name) => text(name).includes(FOR_YOU_MARKER)))
    return 'For you is in the initial bundle: only the router loads its page, with import() in app.routes.ts';
  if (main.some((name) => text(name).includes(MENTION_PICKER_MARKER)))
    return 'the @ picker is in the initial bundle: only the description editor imports it';
  if (
    names.some(
      (name) =>
        text(name).includes(MENTION_PICKER_MARKER) && !text(name).includes(EDITOR_HOST_MARKER),
    )
  )
    return "the @ picker is outside the description editor's chunk: only description-editor.ts imports it";
  if (main.some((name) => text(name).includes(IDEA_SECTIONS_MARKER)))
    return "the idea's sections are in the initial bundle: only the issue page loads them, with @defer";
  if (
    names.some(
      (name) => text(name).includes(IDEA_SECTIONS_MARKER) && text(name).includes(LINKS_MARKER),
    )
  )
    return "the idea's sections are in the issue page's own chunk: the page refers to them outside their @defer blocks";
  if (main.some((name) => text(name).includes(CODE_MARKER)))
    return 'the Code section is in the initial bundle: only the issue page loads it, with @defer';
  if (names.some((name) => text(name).includes(CODE_MARKER) && text(name).includes(LINKS_MARKER)))
    return "the Code section is in the issue page's own chunk: the page refers to it outside its @defer block";
  return null;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const problem = checkInitialBundle(process.argv[2] ?? 'apps/web/dist/web/browser');
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  console.log(
    "the MCP schemas, zod, the description editor, the command menu, the links section, the epic section, the Ideas page, the idea's sections, the issue preview, the click setting, For you, the @ picker and the Code section are not in main; the @ picker is in the editor's chunk; the epic section, the idea's sections and the Code section have their own chunks",
  );
}
