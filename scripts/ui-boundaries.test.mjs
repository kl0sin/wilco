import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { test } from 'node:test';

// The dependency rule of docs/design/design-system.md 6.4, over the non-spec .ts files of apps/web/src/app. Paths are relative to that folder.
const UI = ['ui/atoms', 'ui/molecules', 'ui/layout', 'ui/format'];
const SERVICES = ['api', 'session', 'theme', 'toasts', 'commands', 'live'];
const FEATURES = [
  'sign-in',
  'projects',
  'issues',
  'connect',
  'people',
  'status',
  'not-found',
  'settings',
  'styleguide',
  'ideas',
  'for-you',
  'code',
  'attachments',
  'help',
  'support',
];
const DENIED_IN_UI = ['@angular/router', '@angular/common/http'];
/** The feature files the styleguide may import (6.4): presentational parts and their invented fixtures. */
const STYLEGUIDE_SHOWS = [
  // People's table for Owners and Admins and the rule for its controls (connect and people design, round 3).
  'people/people-table.ts',
  'people/row-actions.ts',
  // People's Invite line (sign-in invitations design, option A).
  'people/invite-form.ts',
  // Help's presentational parts (help prototype).
  'help/guide-blocks.ts',
  'help/help-article.ts',
  'help/help-results.ts',
  'issues/details-rail.ts',
  'issues/status-control.ts',
  'issues/move-panel.ts',
  'issues/conflict-banner.ts',
  'issues/activity-section.ts',
  'issues/description-field.ts',
  'issues/description-card.ts',
  'issues/mention-picker.ts',
  'issues/issue-header.ts',
  'issues/presence-line.ts',
  'issues/issue-skeleton.ts',
  'issues/idea-skeleton-head.ts',
  'issues/preview-head.ts',
  'issues/issue-list.ts',
  'issues/issue-row.ts',
  'issues/backlog-list.ts',
  'issues/backlog-filters.ts',
  'issues/sprint-card.ts',
  'issues/sprint-dialog.ts',
  'issues/board.ts',
  'issues/board-card.ts',
  'issues/board-column.ts',
  'issues/board-done-panel.ts',
  'issues/board-done-rail.ts',
  'issues/board-lane-switch.ts',
  'issues/board-since.ts',
  'issues/blocked-chip.ts',
  'issues/label-chips.ts',
  'issues/link-row.ts',
  'issues/link-picker.ts',
  'issues/links-section.ts',
  'issues/epic-filter.ts',
  'issues/view-line.ts',
  'issues/view-words.ts',
  'issues/request-line.ts',
  'issues/testing.ts',
  'ideas/idea-adder.ts',
  'ideas/idea-list.ts',
  'ideas/idea-state.ts',
  'ideas/idea-words.ts',
  'ideas/idea-filters.ts',
  'ideas/ideas-filter-bar.ts',
  'ideas/ideas-showing.ts',
  'ideas/update-composer.ts',
  'ideas/view-menus.ts',
  'ideas/columns-panel.ts',
  'ideas/testing.ts',
  'for-you/desk-row.ts',
  'for-you/coming-strip.ts',
  'for-you/for-you-desk.ts',
  'for-you/testing.ts',
  'code/code-section.ts',
  'code/where-card.ts',
  'code/release-suggestion.ts',
  'code/release-customers.ts',
  'code/release-issues.ts',
  'code/ship-dialog.ts',
  // The epic's branch as its page draws it (epic branch design).
  'code/epic-branch-view.ts',
  'code/testing.ts',
  'settings/code-environments.ts',
  'settings/second-environment-dialog.ts',
  'settings/deleted-row.ts',
  'settings/ideas-part.ts',
  'settings/settings.store.ts',
  'settings/time-zones.ts',
  'settings/zone-select.ts',
  'settings/targets-part.ts',
  'settings/kinds-editor.ts',
  'settings/solved-when-part.ts',
  'attachments/attachments.store.ts',
  'attachments/file-strip.ts',
  'attachments/file-viewer.ts',
  'attachments/drop-veil.ts',
  'attachments/composer-files.ts',
  'attachments/testing.ts',
  'connect/connect-tiles.ts',
  'connect/connect-steps.ts',
  'connect/connection-list.ts',
  'connect/connected-card.ts',
  'connect/testing.ts',
  // The support portal's presentational parts and their invented fixtures (Customer Service web plan).
  'support/auth-frame.ts',
  'support/message-entry.ts',
  'support/portal-header.ts',
  'support/preview-bar.ts',
  'support/product-card.ts',
  'support/reply-box.ts',
  'support/request-list.ts',
  'support/state-words.ts',
  'support/testing.ts',
];

/** The folder a file belongs to: `ui/atoms`, a service, a feature, `shell`, or '' for the files of the app root. */
function area(path) {
  const parts = path.split('/');
  if (parts.length === 1) return '';
  return parts[0] === 'ui' ? `${parts[0]}/${parts[1]}` : parts[0];
}

/** What a file imports: package specifiers as they are, relative ones resolved to a path. Dynamic imports count for the boundaries, not for cycles. */
function importsOf(path, source) {
  const found = [];
  const add = (specifier, dynamic) =>
    found.push({
      dynamic,
      target: specifier.startsWith('.')
        ? `${normalize(join(dirname(path), specifier))}.ts`
        : specifier,
      package: !specifier.startsWith('.'),
    });
  // Any quote: Prettier makes them single, but the rule must not depend on it.
  const quoted = String.raw`(['"\`])([^'"\`]+)\1`;
  for (const match of source.matchAll(
    new RegExp(String.raw`^\s*(?:import|export)\b[^;]*?\bfrom\s*` + quoted, 'gm'),
  ))
    add(match[2], false);
  for (const match of source.matchAll(new RegExp(String.raw`^\s*import\s*` + quoted, 'gm')))
    add(match[2], false);
  for (const match of source.matchAll(
    new RegExp(String.raw`\bimport\(\s*` + quoted + String.raw`\s*\)`, 'g'),
  ))
    add(match[2], true);
  return found;
}

/** The imports from one feature into another that the design asks for by name, each with its reason. */
const FEATURE_DOORS = [
  // People's table names each person's assistant as the connect page names a connection (connect and people design, round 3).
  // The issue's container defers an idea's sections, and provides their page state per instance (issue preview design, "One renderer"; call 15).
  { from: 'issues/issue-work.ts', to: 'ideas/idea-sections.ts' },
  { from: 'issues/issue-work.ts', to: 'ideas/idea-page-state.ts' },
  // The loading skeleton counts an idea's Details with the idea's own function, outside its chunk, so its rows are the ones the idea draws (design system, the issue skeleton).
  { from: 'issues/idea-skeleton-head.ts', to: 'ideas/idea-rail.ts' },
  // …and lays out an update's sentence as the idea says it, mentions and all (minors round 2, skeletons).
  { from: 'issues/idea-skeleton-head.ts', to: 'ideas/idea-words.ts' },
  // An idea's two fixed ids take the container's prefix, as the issue's parts do (call 35).
  { from: 'ideas/delivered-by.ts', to: 'issues/id-prefix.ts' },
  { from: 'ideas/idea-sections.ts', to: 'issues/id-prefix.ts' },
  // Delivered by attaches with the links' picker and its search, in the card (ideas design, "The web: the idea's page").
  { from: 'ideas/delivered-by.ts', to: 'issues/link-picker.ts' },
  { from: 'ideas/delivered-by.ts', to: 'issues/link-search.ts' },
  // An empty board field's menu on the list says where options are added, in the words the issue page's Details uses (one place for both).
  { from: 'ideas/idea-row.ts', to: 'issues/add-options.ts' },
  // The Workflow page stands the statuses in the board's order, open then done, with the board's own function (flow scan 2026-12-18).
  { from: 'settings/workflow-section.ts', to: 'issues/board.ts' },
  // Columns opens the settings' field form for a board field's options, the same form, loaded when first opened (ideas design, "Columns").
  { from: 'ideas/columns-panel.ts', to: 'settings/field-form.ts' },
  // The Ideas page defers the issue preview's pane over its rows (issue preview design, "Constraints"; plan 4b.2).
  { from: 'ideas/ideas-page.ts', to: 'issues/issue-preview.ts' },
  // For you defers the issue preview's pane beside its rows, as the issue list does (For you design, "Constraints"; plan 2b.1).
  { from: 'for-you/for-you-page.ts', to: 'issues/issue-preview.ts' },
  // The Ideas list takes saved views with the issue pages' Showing-line part, its words and the views' store (views design, delivery B).
  { from: 'ideas/ideas-page.ts', to: 'issues/view-line.ts' },
  { from: 'ideas/ideas-page.ts', to: 'issues/view-words.ts' },
  { from: 'ideas/ideas-page.ts', to: 'issues/views.store.ts' },
  // A project's own Ideas page takes its project's name and role from the shell's project list while it has no Ideas (Ideas per project design, "The page").
  { from: 'ideas/ideas-page.ts', to: 'projects/projects.store.ts' },
  // The issue page defers the Code section from its own chunk and reads the project's branch prefix and the issue's code through the code store; the header's "Copy branch name" says it as the section's empty line does (code-and-releases design, "The issue page").
  { from: 'issues/issue-work.ts', to: 'code/code-section.ts' },
  { from: 'issues/issue-work.ts', to: 'code/code.store.ts' },
  { from: 'issues/issue-header.ts', to: 'code/code-words.ts' },
  // The issue's files (attachments design): the issue's holder provides their store and mounts the drop veil and the viewer; the description card draws the strip and Attach a file; the editors take files into their text and the comment form its rows; the reader and a comment draw them.
  { from: 'issues/issue-work.ts', to: 'attachments/attachments.store.ts' },
  { from: 'issues/issue-work.ts', to: 'attachments/drop-veil.ts' },
  { from: 'issues/issue-work.ts', to: 'attachments/file-viewer.ts' },
  { from: 'issues/description-card.ts', to: 'attachments/attachments.store.ts' },
  { from: 'issues/description-card.ts', to: 'attachments/file-glyph.ts' },
  { from: 'issues/description-card.ts', to: 'attachments/file-strip.ts' },
  { from: 'issues/description-card.ts', to: 'attachments/glide.ts' },
  { from: 'issues/description-field.ts', to: 'attachments/file-target.ts' },
  { from: 'issues/description-editor.ts', to: 'attachments/attachments.store.ts' },
  { from: 'issues/comment-form.ts', to: 'attachments/attachments.store.ts' },
  { from: 'issues/comment-form.ts', to: 'attachments/composer-files.ts' },
  { from: 'issues/comment-entry.ts', to: 'attachments/attachments.store.ts' },
  { from: 'issues/comment-entry.ts', to: 'attachments/comment-files.ts' },
  // The portal shows a request's files as the team's app does (portal files brief): a line takes the kind's glyph, and a request's page mounts the team's viewer, fed by the page with the portal's own addresses. Never the attachments' store, which reaches the team's API.
  { from: 'support/message-entry.ts', to: 'attachments/file-glyph.ts' },
  { from: 'support/request-page.ts', to: 'attachments/file-viewer.ts' },
  // A customer writes a request's description and their replies in the team's description editor (owner, 2026-12-17), through its field, which loads the editor's chunk; with no files and no mentions it reaches no team route.
  { from: 'support/new-request-page.ts', to: 'issues/description-field.ts' },
  { from: 'support/reply-box.ts', to: 'issues/description-field.ts' },
  // Customer Service switched in its settings shows in the sidebar's project list at once (review I6).
  { from: 'settings/service.store.ts', to: 'projects/projects.store.ts' },
  { from: 'issues/markdown-view.ts', to: 'attachments/attachments.store.ts' },
  // The New issue dialog takes files into its description as the issue page's editor does: its own store keeps them unsent till the issue is created, its own veil, and a comment's rows for any file but a picture (attachments design, "Files in the New issue dialog" and "Files outside the text").
  { from: 'issues/new-issue-dialog.ts', to: 'attachments/attachments.store.ts' },
  { from: 'issues/new-issue-dialog.ts', to: 'attachments/composer-files.ts' },
  { from: 'issues/new-issue-dialog.ts', to: 'attachments/drop-veil.ts' },
  // Settings › Code and environments, and its aside's example branch name, read and write the same store (design, "Settings › Code and environments").
  { from: 'settings/code-section.ts', to: 'code/code.store.ts' },
  { from: 'settings/settings-page.ts', to: 'code/code.store.ts' },
  // While a project has nothing set up, its tab shows an example of what an issue then shows, drawn with the issue page's own Code glyphs and styles (code settings setup design, "The example").
  { from: 'settings/code-example.ts', to: 'code/code-glyph.ts' },
  // Organisation › GitHub reads the organisation's connection through the same store (code rules design, "GitHub moves to the organisation").
  { from: 'settings/org-github-section.ts', to: 'code/code.store.ts' },
  // Settings' code rules read and write through the same store (code rules design, decision 7).
  { from: 'settings/code-rules.ts', to: 'code/code.store.ts' },
  // Delivery 4: the Details rail's Environment row opens the one hover card; Settings' environments write through the code store; a release's description is the issue's description card and editor; Releases and a release take the project's name and role from the shell's project list (code-and-releases design, "Details, the Environment row", "The release page").
  { from: 'issues/details-rail.ts', to: 'code/where-card.ts' },
  // The Release row's "From the code" is the release page's suggestion entry, and the picker's change goes through the releases' one write with its toast and Undo (release planning design, "The issue").
  { from: 'issues/details-rail.ts', to: 'code/release-suggestion.ts' },
  { from: 'issues/issue-work.ts', to: 'code/release-moves.ts' },
  { from: 'settings/code-environments.ts', to: 'code/code.store.ts' },
  { from: 'code/release-page.ts', to: 'issues/description-card.ts' },
  { from: 'code/release-page.ts', to: 'projects/projects.store.ts' },
  { from: 'code/releases-page.ts', to: 'projects/projects.store.ts' },
  // The epic's branch's crumbs draw the project's tile from the shell's project list (epic branch design, "The page").
  { from: 'code/epic-branch-page.ts', to: 'projects/projects.store.ts' },
  // For you's all-clear stage offers the person's projects as the way on, read from the shell's list (empty-states prototype, take A).
  { from: 'for-you/for-you-page.ts', to: 'projects/projects.store.ts' },
  // The issue's loading skeleton lays out its crumbs with the project's name from the shell's list, so they wrap where the page's will (review-phone I-2).
  { from: 'issues/issue-work.ts', to: 'projects/projects.store.ts' },
];
/** Why `from` may not import `to` (both areas), or null when it may. `toPath` tells a feature's store from its pages; `fromPath` finds a feature door. */
function refusal(from, to, toPath, fromPath) {
  if (from === '') return null;
  // Molecules are made of atoms only: one molecule never builds on another (shared looks go to shared classes).
  if (from === 'ui/molecules' && to === 'ui/molecules') return 'a molecule imports only atoms';
  if (from === to) return null;
  if (from.startsWith('ui/')) {
    if (!to.startsWith('ui/')) return 'ui/ imports only ui/';
    if (from === 'ui/atoms') return 'an atom imports only atoms';
    if (from === 'ui/molecules' && to !== 'ui/atoms') return 'a molecule imports only atoms';
    if (['ui/layout', 'ui/format'].includes(from) && to !== 'ui/atoms')
      return 'layout and format import only atoms';
    return null;
  }
  if (SERVICES.includes(from)) {
    if (SERVICES.includes(to)) return null;
    if (from === 'toasts' && ['ui/atoms', 'ui/molecules'].includes(to)) return null;
    return to.startsWith('ui/')
      ? 'only toasts, of the app services, imports ui/'
      : 'an app service imports only app services';
  }
  if (FEATURES.includes(from)) {
    if (to.startsWith('ui/') || SERVICES.includes(to)) return null;
    // The dev-only styleguide shows the feature-local parts on this list as they are, so its checks scan the real ones; nothing else of a feature (a page, a store, a service that injects one, a client that calls the API).
    if (from === 'styleguide' && FEATURES.includes(to))
      return STYLEGUIDE_SHOWS.includes(toPath)
        ? null
        : 'the styleguide imports only the feature parts it shows (6.4)';
    // The doors between two features: the issue's container defers an idea's sections from the idea's own chunk (ideas design, "The web: where Ideas sits": an idea's page is the issue page), and the rest of FEATURE_DOORS.
    if (FEATURE_DOORS.some((door) => door.from === fromPath && door.to === toPath)) return null;
    return FEATURES.includes(to)
      ? 'a feature never imports another feature'
      : `a feature does not import ${to}`;
  }
  if (from === 'shell') {
    if (to.startsWith('ui/') || SERVICES.includes(to)) return null;
    if (FEATURES.includes(to) && toPath.endsWith('.store.ts')) return null;
    return 'the shell imports ui/, app services and feature stores only';
  }
  return `${from} is not in the table of section 6.4`;
}

/** Every import that breaks the rule, and every import cycle, as readable lines. */
export function boundaryViolations(files) {
  const found = [];
  const graph = new Map();
  for (const [path, source] of Object.entries(files)) {
    const from = area(path);
    if (from !== '' && ![...UI, ...SERVICES, ...FEATURES, 'shell'].includes(from))
      found.push(`${path}: ${from} is not in the table of section 6.4`);
    const edges = [];
    for (const { target, package: pkg, dynamic } of importsOf(path, source)) {
      if (pkg) {
        if (from.startsWith('ui/') && DENIED_IN_UI.some((name) => target.startsWith(name)))
          found.push(`${path} imports ${target}: ui/ never imports the router or HTTP`);
        continue;
      }
      if (!dynamic) edges.push(target);
      const why = refusal(from, area(target), target, path);
      if (why !== null) found.push(`${path} imports ${target}: ${why}`);
    }
    graph.set(path, edges);
  }
  // Depth-first search; a grey node met again closes a cycle.
  const state = new Map();
  const visit = (path, trail) => {
    state.set(path, 'grey');
    for (const next of graph.get(path) ?? []) {
      if (state.get(next) === 'grey')
        found.push(`import cycle: ${[...trail.slice(trail.indexOf(next)), next].join(' -> ')}`);
      else if (!state.has(next) && graph.has(next)) visit(next, [...trail, next]);
    }
    state.set(path, 'black');
  };
  for (const path of [...graph.keys()].sort()) if (!state.has(path)) visit(path, [path]);
  return found;
}

test('allows what the table of section 6.4 allows', () => {
  assert.deepEqual(
    boundaryViolations({
      'app.routes.ts': "import { A } from './projects/page';\nimport('./styleguide/routes');",
      'ui/atoms/chip.ts': "import { Component } from '@angular/core';\nimport { K } from './key';",
      'ui/atoms/key.ts': "import type { Size } from '@wilco/contracts';",
      'ui/molecules/field.ts': "import { K } from '../atoms/key';",
      'ui/layout/page.ts': "import { K } from '../atoms/key';",
      'toasts/toasts.ts':
        "import { K } from '../ui/atoms/key';\nimport { F } from '../ui/molecules/field';\nimport { S } from '../session/store';",
      'session/store.ts': "import { Router } from '@angular/router';",
      // The command registry and recent issues: an app service that reads other services.
      'commands/x.ts': "import { S } from '../session/session.store';",
      'projects/page.ts':
        "import { F } from '../ui/molecules/field';\nimport { T } from '../toasts/toasts';\nimport { P } from './projects.store';",
      'projects/projects.store.ts': "import { S } from '../session/store';",
      'shell/switcher.ts': "import { P } from '../projects/projects.store';",
      // The styleguide shows the feature-local parts it cannot rebuild (the issue parts), never a page or a store.
      'styleguide/issue-parts.ts':
        "import { R } from '../issues/issue-row';\nimport { D } from '../issues/details-rail';\nimport { F } from '../issues/testing';",
      // The feature doors: the issue's container defers an idea's sections and provides their state; Delivered by attaches with the links' picker and search; an idea's ids take the container's prefix.
      'issues/issue-work.ts':
        "import { H } from '../ideas/idea-sections';\nimport { S } from '../ideas/idea-page-state';",
      'ideas/delivered-by.ts':
        "import { P } from '../issues/link-picker';\nimport { L } from '../issues/link-search';\nimport { I } from '../issues/id-prefix';",
      'ideas/columns-panel.ts': "import { F } from '../settings/field-form';",
      'ideas/idea-sections.ts': "import { I } from '../issues/id-prefix';",
      'ideas/ideas-page.ts': "import { P } from '../issues/issue-preview';",
      'for-you/for-you-page.ts': "import { P } from '../issues/issue-preview';",
    }),
    [],
  );
});

test('refuses each import the table forbids', () => {
  const cases = {
    'ui/atoms/a.ts': ["import { R } from '@angular/router';", 'never imports the router'],
    'ui/atoms/b.ts': ["import { H } from '@angular/common/http';", 'never imports the router'],
    'ui/atoms/c.ts': ["import { S } from '../../session/store';", 'ui/ imports only ui/'],
    'ui/atoms/d.ts': ["import { F } from '../molecules/field';", 'an atom imports only atoms'],
    'ui/atoms/e.ts': ["import { P } from '../layout/page';", 'an atom imports only atoms'],
    'ui/molecules/f.ts': ["import { P } from '../layout/page';", 'a molecule imports only atoms'],
    'ui/molecules/m.ts': ["import { F } from './field';", 'a molecule imports only atoms'],
    'session/g.ts': [
      "import { K } from '../ui/atoms/key';",
      'only toasts, of the app services, imports ui/',
    ],
    'api/h.ts': ["import { P } from '../projects/page';", 'an app service imports only app'],
    'commands/x.ts': [
      "import { I } from '../ui/atoms/icon';",
      'only toasts, of the app services, imports ui/',
    ],
    'issues/i.ts': [
      "import { P } from '../projects/projects.store';",
      'a feature never imports another feature',
    ],
    'projects/j.ts': ["import { S } from '../shell/top-bar';", 'a feature does not import shell'],
    'shell/k.ts': ["import { P } from '../projects/page';", 'feature stores only'],
    'styleguide/q.ts': [
      "import { P } from '../issues/issue-page';",
      'the styleguide imports only the feature parts it shows',
    ],
    'styleguide/r.ts': [
      "import { S } from '../issues/issue.store';",
      'the styleguide imports only the feature parts it shows',
    ],
    // A stateful service of a feature (it injects stores) is no part to show, nor is anything that calls the API.
    'styleguide/t.ts': [
      "import { E } from '../issues/issue-editor';",
      'the styleguide imports only the feature parts it shows',
    ],
    'styleguide/u.ts': [
      "import { R } from '../status/readiness.client';",
      'the styleguide imports only the feature parts it shows',
    ],
    'issues/s.ts': [
      "import { S } from '../styleguide/issue-parts';",
      'a feature never imports another feature',
    ],
    // The door is one file to one file: another issues file, or another ideas file, stays shut.
    'issues/issue-header.ts': [
      "import { H } from '../ideas/idea-sections';",
      'a feature never imports another feature',
    ],
    'issues/issue-work.ts': [
      "import { S } from '../ideas/ideas.store';",
      'a feature never imports another feature',
    ],
    // The portal's doors take the glyph and the viewer only, never the team's store.
    'support/request-page.ts': [
      "import { S } from '../attachments/attachments.store';",
      'a feature never imports another feature',
    ],
    // The page no longer holds the idea's sections: its container does.
    'issues/issue-page.ts': [
      "import { H } from '../ideas/idea-sections';",
      'a feature never imports another feature',
    ],
    'ideas/idea-row.ts': [
      "import { I } from '../issues/id-prefix';",
      'a feature never imports another feature',
    ],
    'ideas/idea-sections.ts': [
      "import { P } from '../issues/link-picker';",
      'a feature never imports another feature',
    ],
    'ideas/delivered-by.ts': [
      "import { S } from '../issues/issue.store';",
      'a feature never imports another feature',
    ],
    // Only the Ideas page defers the preview: its opener decides and writes the address, never imports the frame (design, "Constraints", rule (d)).
    'ideas/idea-open.ts': [
      "import { P } from '../issues/issue-preview';",
      'a feature never imports another feature',
    ],
    // Only For you's page defers the pane: its desk row never imports the frame.
    'for-you/desk-row.ts': [
      "import { P } from '../issues/issue-preview';",
      'a feature never imports another feature',
    ],
    'parts/l.ts': ["import { K } from '../ui/atoms/key';", 'parts is not in the table'],
    // Double quotes and backticks, which Prettier would rewrite but this test must not rely on.
    'ui/atoms/n.ts': ['import { S } from "../../session/store";', 'ui/ imports only ui/'],
    'ui/atoms/o.ts': ['import "../../session/store";', 'ui/ imports only ui/'],
    'ui/atoms/p.ts': ['const s = () => import(`../../session/store`);', 'ui/ imports only ui/'],
  };
  for (const [path, [source, reason]] of Object.entries(cases)) {
    const found = boundaryViolations({ [path]: source });
    assert.ok(
      found.some((line) => line.includes(reason)),
      `${path} should be refused (${reason}), got ${JSON.stringify(found)}`,
    );
  }
});

test('finds an import cycle, and ignores dynamic imports for cycles', () => {
  const found = boundaryViolations({
    'session/a.ts': "import { B } from './b';",
    'session/b.ts': "import { C } from './c';",
    'session/c.ts': "import { A } from './a';",
    'session/d.ts': "import { E } from './e';",
    'session/e.ts': "const d = () => import('./d');",
  });
  assert.deepEqual(found, [
    'import cycle: session/a.ts -> session/b.ts -> session/c.ts -> session/a.ts',
  ]);
});

test('the web app keeps the dependency rule and has no import cycle', () => {
  const root = 'apps/web/src/app';
  const files = Object.fromEntries(
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      // Specs may import test helpers from anywhere.
      .filter((entry) => !entry.name.endsWith('.spec.ts'))
      .map((entry) => {
        const path = `${entry.parentPath}/${entry.name}`;
        return [path.slice(root.length + 1), readFileSync(path, 'utf8')];
      }),
  );
  assert.deepEqual(boundaryViolations(files), []);
});

test('the production build swaps the dev routes for an empty list', () => {
  const angular = JSON.parse(readFileSync('apps/web/angular.json', 'utf8'));
  const production = angular.projects.web.architect.build.configurations.production;
  assert.deepEqual(production.fileReplacements, [
    { replace: 'src/app/dev-routes.ts', with: 'src/app/dev-routes.prod.ts' },
  ]);
});

/**
 * For you design call 51: every single-letter key the web app claims (a letter, or `[`, the sidebar's fold), by the files claiming it (non-spec .ts of apps/web/src/app): `opensOnKey(…, 'x', …)`, `walkKey(` (J and K), a handler's `event.key === 'x'` or `!== 'x'`, a template's `keydown.x`. A letter claimed through a variable is not seen (the board's arrows): such a claim names its letters in a literal.
 */
function keyClaims(files) {
  const claims = {};
  const claim = (letter, path) => (claims[letter.toLowerCase()] ??= new Set()).add(path);
  for (const [path, text] of Object.entries(files)) {
    if (path === 'commands/page-keys.ts') continue;
    for (const call of text.matchAll(/(?<!function )opensOnKey\(([^;]*?)\)\s*(?:[;&|)?:]|$)/gm))
      for (const [, letter] of call[1].matchAll(/['"]([a-zA-Z[?])['"]/g)) claim(letter, path);
    if (/(?<!function )walkKey\(/.test(text)) for (const letter of ['j', 'k']) claim(letter, path);
    for (const [, letter] of text.matchAll(
      /\.key(?:\.toLowerCase\(\))?\s*[!=]==\s*['"]([a-zA-Z[?])['"]/g,
    ))
      claim(letter, path);
    for (const [, letter] of text.matchAll(/keydown\.([a-zA-Z])(?![a-zA-Z])/g)) claim(letter, path);
  }
  return Object.fromEntries(
    Object.entries(claims)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([letter, paths]) => [letter, [...paths].sort()]),
  );
}

test('finds a key claim in each of its shapes', () => {
  assert.deepEqual(
    keyClaims({
      'issues/issue-work.ts':
        "if (opensOnKey(event, this.dialogs.openDialogs.length, 'r', this.host)) {",
      'ideas/idea-row.ts': "if (event.key !== 'f' && event.key !== 'F') return;",
      'issues/x-page.ts': 'const step = walkKey(event, open);',
      'shell/y.ts': "host: { '(keydown.n)': 'n()' }",
      'shell/z.ts': "return event.key === '[' && !event.metaKey;",
      'help/q.ts': "if (event.key !== '?' || event.altKey) return;",
    }),
    {
      '?': ['help/q.ts'],
      '[': ['shell/z.ts'],
      f: ['ideas/idea-row.ts'],
      j: ['issues/x-page.ts'],
      k: ['issues/x-page.ts'],
      n: ['shell/y.ts'],
      r: ['issues/issue-work.ts'],
    },
  );
});

/** Who holds each letter today. A new claimant changes this table on purpose, after checking that no two of a letter's claimants answer one press (one holder: the page, or one frame). */
const KEY_CLAIMS = {
  // ? opens the screen's help, or the help home (help prototype, recommendation 2): Shift+/ on most layouts, never with Alt, Ctrl or ⌘.
  '?': ['help/help.store.ts'],
  // [ folds and unfolds the sidebar (sidebar polish, take A): the bare key, never ⌘[ (the browser's Back).
  '[': ['shell/sidebar.ts'],
  a: ['ideas/delivered-by.ts'],
  c: ['ideas/ideas-page.ts', 'issues/new-issue.ts'],
  e: ['issues/description-card.ts'],
  // F follows or stops following: the issue's own in each holder, and on For you the open issue's or the focused row's (For you plan, task 3.2).
  f: ['for-you/for-you-page.ts', 'issues/issue-work.ts'],
  j: [
    'commands/preview-gesture.ts',
    'for-you/for-you-page.ts',
    'ideas/ideas-page.ts',
    'issues/backlog-page.ts',
    'issues/board-page.ts',
    'issues/issue-list-page.ts',
    'issues/issue-page.ts',
  ],
  k: [
    'commands/preview-gesture.ts',
    'for-you/for-you-page.ts',
    'ideas/ideas-page.ts',
    'issues/backlog-page.ts',
    'issues/board-page.ts',
    'issues/issue-list-page.ts',
    'issues/issue-page.ts',
    // ⌘K, the command launcher: with a modifier, never a single key.
    'shell/command-launcher.ts',
  ],
  l: ['issues/issue-work.ts'],
  // N goes to the next card or row that needs the person, in each of the four views that draw foot lines: one view on screen at a time (For you plan, task 5.3).
  n: [
    'ideas/ideas-page.ts',
    'issues/backlog-page.ts',
    'issues/board-page.ts',
    'issues/issue-list-page.ts',
  ],
  r: ['for-you/for-you-page.ts'],
  u: ['ideas/idea-row.ts'],
  // V saves the open filters as a view (views design, "The Showing line's acts").
  v: ['issues/view-line.ts'],
  // X says there is nothing to answer, where a mention waits: like F, the issue's own in each holder, and on For you the open issue's or the focused row's (For you plan, task 4c.3).
  x: ['for-you/for-you-page.ts', 'issues/issue-work.ts'],
};

test('every single-letter key has the claimants the table names: R is For you’s alone, F is the follow’s, X is Nothing to answer’s, N is the views’ Next for you (For you design call 51)', () => {
  const root = 'apps/web/src/app';
  const files = Object.fromEntries(
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
      .filter((entry) => !entry.name.endsWith('.spec.ts'))
      .map((entry) => {
        const path = `${entry.parentPath}/${entry.name}`;
        return [path.slice(root.length + 1), readFileSync(path, 'utf8')];
      }),
  );
  const claims = keyClaims(files);
  assert.deepEqual(claims, KEY_CLAIMS);
});
