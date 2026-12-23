import type { McpServer, ServerContext } from '@modelcontextprotocol/server';
import type { Logger } from '@nestjs/common';
import {
  answerReleaseSuggestionInput,
  answerReleaseSuggestionOutput,
  type CodeRelease,
  type CodeReleaseCounts,
  type CodeReleaseState,
  createReleaseInput,
  getReleaseInput,
  getReleaseOutput,
  listReleasesInput,
  listReleasesOutput,
  releaseRisk,
  releaseWriteOutput,
  setReleaseInput,
  setReleaseNotesInput,
  setReleaseOutput,
  shareOf,
  shipReleaseInput,
  shipReleaseOutput,
  updateReleaseInput,
} from '@wilco/contracts';
import * as z from 'zod/mini';
import type { Access } from '../access/access.js';
import type { ReleasesService } from '../code/releases.service.js';
import { validationFailed } from '../http/api-error.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { withJsonSchema } from './json-schema.js';
import { customerLine, releaseLines, releaseListLines, releaseWords, toldWords } from './text.js';
import type { runTool } from './tool-result.js';

// The release tools (release planning design, "MCP tools"): reads for every token, writes for issues:write only. Answers carry shares in whole percent and the listed rows, never other counts; the risk word's calendar is UTC.

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;
const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const todayUtc = () => new Date().toISOString().slice(0, 10);

type Line = {
  name: string;
  state: CodeReleaseState;
  target: string | null;
  share: { done: number; inProgress: number } | null;
  risk: number | null;
  cutAt: string | null;
  shippedAt: string | null;
};
const line = (
  r: { name: string; target?: string | null; counts?: CodeReleaseCounts },
  state: CodeReleaseState,
  next: boolean,
  times: { cutAt?: string | null; shippedAt?: string | null } = {},
): Line => ({
  name: r.name,
  state,
  target: r.target ?? null,
  share: r.counts === undefined ? null : shareOf(r.counts),
  risk: next && r.counts !== undefined ? releaseRisk(r.target ?? null, r.counts, todayUtc()) : null,
  cutAt: times.cutAt ?? null,
  shippedAt: times.shippedAt ?? null,
});
const lineOf = (r: CodeRelease): Line =>
  line(r, r.state, r.next, { cutAt: r.cutAt, shippedAt: r.shippedAt });

export function registerReleaseTools(
  server: McpServer,
  releases: ReleasesService,
  callAccess: (ctx: ServerContext) => Access,
  run: typeof runTool,
  logger: Logger,
  write: boolean,
): void {
  server.registerTool(
    'list_releases',
    {
      title: "List a project's releases",
      description:
        'A project\'s releases: the next one (its target, its share done, and "not started yet" when its target is two days off or less), the later planned ones, then the open and shipped ones, newest first.',
      inputSchema: withJsonSchema(listReleasesInput),
      outputSchema: withJsonSchema(listReleasesOutput),
      annotations: READ,
    },
    ({ project }, ctx) =>
      run(async () => {
        const list = await releases.list(callAccess(ctx), project);
        const output = z.parse(listReleasesOutput, {
          mode: list.mode,
          next: line(list.next, 'planned', true),
          later: list.later.map((r) => line(r, 'planned', false)),
          releases: list.releases.map((r) =>
            line(r.name === list.open?.name ? list.open : { name: r.name }, r.state, false, r),
          ),
        });
        return { text: releaseListLines(output), structured: output };
      }, logger),
  );

  server.registerTool(
    'get_release',
    {
      title: 'Get a release',
      description:
        'One release by name, or "next" for the next one: its state, target and share done, the customers waiting for it (or, shipped, those it reached), its issues grouped Not started, In progress and Done with how each came in, the code\'s suggestions with their evidence, the warnings, then its notes.',
      inputSchema: withJsonSchema(getReleaseInput),
      outputSchema: withJsonSchema(getReleaseOutput),
      annotations: READ,
    },
    ({ project, name }, ctx) =>
      run(async () => {
        const r = await releases.release(callAccess(ctx), project, name);
        const output = z.parse(getReleaseOutput, {
          release: { ...lineOf(r), next: r.next },
          issues: r.issues.map((i) => ({
            key: i.key,
            title: i.title,
            status: i.status.name,
            group: i.group,
            added: i.how.added,
            from: i.how.from,
            unfinished: i.unfinished,
          })),
          suggestions: r.suggestions,
          warnings: r.warnings,
          notes: r.description,
          customers: r.customers.map((c) => ({
            key: c.key,
            number: c.number,
            company: c.company.name,
            line: customerLine(c),
          })),
          customersHidden: r.customersHidden,
        });
        return { text: releaseLines(output), structured: output };
      }, logger),
  );

  if (!write) return;

  server.registerTool(
    'create_release',
    {
      title: 'Plan a release',
      description:
        'Plans a later release in a project. Without a name it takes the next by the rule (2.7 then 2.8); target is a day (YYYY-MM-DD).',
      inputSchema: withJsonSchema(createReleaseInput),
      outputSchema: withJsonSchema(releaseWriteOutput),
      annotations: WRITE,
    },
    ({ project, name, target }, ctx) =>
      run(async () => {
        const r = await releases.plan(callAccess(ctx), project, {
          ...(name === undefined ? {} : { name }),
          ...(target === undefined ? {} : { target }),
        });
        return {
          text: `Planned ${r.name}.`,
          structured: z.parse(releaseWriteOutput, { release: lineOf(r) }),
        };
      }, logger),
  );

  server.registerTool(
    'update_release',
    {
      title: 'Rename or re-target a release',
      description:
        'Changes a planned release: newName renames it, target (YYYY-MM-DD, or null to clear) sets its target day. A cut release keeps both.',
      inputSchema: withJsonSchema(updateReleaseInput),
      outputSchema: withJsonSchema(releaseWriteOutput),
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ project, name, newName, target }, ctx) =>
      run(async () => {
        const access = callAccess(ctx);
        const { version } = await releases.release(access, project, name);
        const r = await releases.patch(access, project, name, {
          version,
          ...(newName === undefined ? {} : { name: newName }),
          ...(target === undefined ? {} : { target }),
        });
        return {
          text: `${r.name}: ${releaseWords(lineOf(r))}.`,
          structured: z.parse(releaseWriteOutput, { release: lineOf(r) }),
        };
      }, logger),
  );

  server.registerTool(
    'set_release',
    {
      title: 'Put issues in a release',
      description:
        'Plans issues into a planned release (its name, or "next"), or takes them out of theirs with null: an issue taken out stays out until someone plans it, and one in no release stays as it is and joins the next release when Done. The first key names the project. Code never moves a planned issue; only this does. Repeating a call changes nothing.',
      inputSchema: withJsonSchema(setReleaseInput),
      outputSchema: withJsonSchema(setReleaseOutput),
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ keys, release }, ctx) =>
      run(async () => {
        const projectKey = parseIssueKey(keys[0] ?? '')?.projectKey;
        if (projectKey === undefined) throw validationFailed({ keys: 'unknown' });
        const access = callAccess(ctx);
        const answer = await releases.setIssues(access, projectKey, { release, keys });
        const name =
          release === null ? null : (await releases.release(access, projectKey, release)).name;
        const moved = answer.moved.join(', ');
        return {
          text:
            answer.moved.length === 0
              ? 'Nothing changed: each issue is where you asked.'
              : name === null
                ? `Took ${moved} out of their release. They stay out until someone plans them.`
                : `Added ${moved} to ${name}.`,
          structured: z.parse(setReleaseOutput, { moved: answer.moved, release: name }),
        };
      }, logger),
  );

  server.registerTool(
    'ship_release',
    {
      title: 'Ship or cut the next release',
      description:
        'Ships the next release by Done, or cuts it by environments, by its real name (never "next", so a repeated call never ships the release after it). unfinished says where its issues that are not Done (not on staging) go: "move" to the release after it, "out" of any release (they join one again by fact). Shipping emails the customers whose request\'s fix it holds that their request is solved (by environments, once the release reaches the last one); get_release lists them first.',
      inputSchema: withJsonSchema(shipReleaseInput),
      outputSchema: withJsonSchema(shipReleaseOutput),
      annotations: WRITE,
    },
    ({ project, name, unfinished }, ctx) =>
      run(async () => {
        const done = await releases.ship(callAccess(ctx), project, name, { unfinished });
        const r = done.release;
        const verb = r.state === 'shipped' ? `Shipped ${r.name}.` : `Cut ${r.name}.`;
        const left =
          done.unfinished.length === 0
            ? ''
            : done.movedTo === null
              ? ` Took ${done.unfinished.join(', ')} out of any release.`
              : ` Moved ${done.unfinished.join(', ')} to ${done.movedTo}.`;
        const told = toldWords(done.told, done.toldHidden);
        return {
          text: `${verb}${left}${told === '' ? '' : ` ${told}`} ${done.next} is the next release now.`,
          structured: z.parse(shipReleaseOutput, {
            release: lineOf(r),
            unfinished: done.unfinished,
            movedTo: done.movedTo,
            next: done.next,
            told: done.told,
            toldHidden: done.toldHidden,
            toldLine: told,
          }),
        };
      }, logger),
  );

  server.registerTool(
    'set_release_notes',
    {
      title: "Write a release's notes",
      description:
        "Saves a release's whole description (Markdown), replacing what is there. Read it first with get_release.",
      inputSchema: withJsonSchema(setReleaseNotesInput),
      outputSchema: withJsonSchema(releaseWriteOutput),
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ project, name, markdown }, ctx) =>
      run(async () => {
        const access = callAccess(ctx);
        const { version, name: real } = await releases.release(access, project, name);
        const r = await releases.patch(access, project, real, { version, description: markdown });
        return {
          text: `Saved the notes of ${r.name}.`,
          structured: z.parse(releaseWriteOutput, { release: lineOf(r) }),
        };
      }, logger),
  );

  server.registerTool(
    'answer_release_suggestion',
    {
      title: "Answer the code's suggestion",
      description:
        'Answers the pending suggestion on an issue (get_issue says it): "move" puts the issue in the release its code goes out with, "keep" leaves it where it is planned. Only a person or you, never the code, moves a planned issue.',
      inputSchema: withJsonSchema(answerReleaseSuggestionInput),
      outputSchema: withJsonSchema(answerReleaseSuggestionOutput),
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ key, answer }, ctx) =>
      run(async () => {
        const access = callAccess(ctx);
        const { project, id } = await releases.suggestionOfIssue(access, key);
        const { suggestion } = await releases.answer(access, project, id, { answer });
        return {
          text:
            answer === 'move'
              ? `Moved ${key} to ${suggestion.to}.`
              : `${key} stays in ${suggestion.from}. This code will not ask again.`,
          structured: z.parse(answerReleaseSuggestionOutput, { suggestion }),
        };
      }, logger),
  );
}
