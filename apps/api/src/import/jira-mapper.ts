import { adfToMarkdown } from './adf-markdown.js';
import type { Finding, MappedField } from './findings.js';
import type { JiraHistory, JiraIssue, JiraItem } from './jira-types.js';

export const UNKNOWN_ACCOUNT = 'wilco:missing-author'; // never a Jira accountId; Jira's own 'unknown' is an account of its own (decision 16)
export const UNKNOWN_NAME = 'Unknown Jira user';

export type ProjectShape = {
  key: string;
  types: readonly { id: string; name: string; level: 'epic' | 'standard' }[];
  statuses: readonly {
    id: string;
    name: string;
    category: 'todo' | 'in_progress' | 'done';
    resolutions: readonly string[];
  }[];
};
export type MapContext = {
  source: string;
  project: ProjectShape;
  people: ReadonlyMap<string, string>;
  sizeField: string | null;
};
export type ImportedIssue = {
  externalId: string;
  number: number;
  title: string;
  description: string;
  typeId: string;
  statusId: string;
  resolution: string | null;
  resolvedAt: string | null;
  priority: 'highest' | 'high' | 'medium' | 'low' | 'lowest';
  labels: string[];
  size: 'XS' | 'S' | 'M' | 'L' | 'XL' | null;
  reporterId: string;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
};
export type ImportedEvent = {
  externalId: string;
  request: string; // the Jira history id, or '<issueId>:created': one request_id per value (decision 10)
  occurredAt: string;
  actorId: string;
  kind: 'created' | 'field_changed' | 'transitioned';
  field: string | null;
  oldValue: unknown;
  newValue: unknown; // null: none
  oldDisplay: string | null;
  newDisplay: string | null;
  meta: Record<string, string>;
};
export type Mapped = { issue: ImportedIssue; events: ImportedEvent[]; findings: Finding[] };

type Status = ProjectShape['statuses'][number];
type Priority = ImportedIssue['priority'];
type Size = NonNullable<ImportedIssue['size']>;

const PRIORITIES: readonly Priority[] = ['highest', 'high', 'medium', 'low', 'lowest'];
const SIZES: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];
// Maps, not objects: a key Jira sends is never read as an Object property.
const CATEGORIES: ReadonlyMap<string, Status['category']> = new Map([
  ['new', 'todo'],
  ['indeterminate', 'in_progress'],
  ['done', 'done'],
]);
// The limits of the issue contracts (`titleSchema`, `labelsSchema`, `descriptionSchema`), counted in code points as PostgreSQL counts them (decision 13). The contracts count UTF-16 units, so a title of astral characters may import whole and still be refused when it is sent back unchanged.
const TITLE_LIMIT = 255;
const LABEL_LIMIT = 50;
const LABELS_LIMIT = 20;
const DESCRIPTION_LIMIT = 50_000;
// Changelog fields whose last value is compared with the issue as Jira sends it now (decision 19), by their wilco name.
const REPLAYED: ReadonlyMap<string, string> = new Map([
  ['status', 'status'],
  ['resolution', 'resolution'],
  ['priority', 'priority'],
  ['issuetype', 'type'],
  ['summary', 'title'],
  ['assignee', 'assignee'],
]);

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const ISO_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const codePoints = (text: string, limit: number) => Array.from(text).slice(0, limit).join('');
// The field an item changes: its id, else its name in lower case (facts §4: either may be null).
const fieldOf = (item: JiraItem) => item.fieldId ?? item.field?.toLowerCase() ?? null;

// '2026-03-02T09:14:05.123+0000' → '2026-03-02T09:14:05.123Z'; null when it does not parse (decision 18).
export function jiraTime(text: string): string | null {
  const iso = text.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const parts = ISO_TIME.exec(iso);
  if (parts === null) return null;
  // Date rolls 30 February into March and 24:00 into the next day: only a time that exists is taken.
  const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const wall = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    wall.getUTCFullYear() !== year ||
    wall.getUTCMonth() !== month - 1 ||
    wall.getUTCDate() !== day ||
    wall.getUTCHours() !== hour ||
    wall.getUTCMinutes() !== minute ||
    wall.getUTCSeconds() !== second
  )
    return null;
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

// Strips NUL and replaces lone surrogates (decision 13); `changed` says whether anything was.
export function clean(text: string): { text: string; changed: boolean } {
  const cleaned = text.replaceAll('\u0000', '').replace(LONE_SURROGATE, '�');
  return { text: cleaned, changed: cleaned !== text };
}

const nameOf = (text: string | null | undefined): string | null => {
  const name = text == null ? '' : clean(text).text.trim();
  return name === '' ? null : name;
};

// Every account the issues and their changelogs name, by accountId (decision 16): its display name (decision 16's two passes over the whole run, cleaned as decision 13 says) and whether it is an app. UNKNOWN_ACCOUNT is in it whenever a history has no author or an issue has neither reporter nor creator.
export function accountsOfRun(
  run: readonly { issue: JiraIssue; histories: readonly JiraHistory[] }[],
): Map<string, { name: string; app: boolean }> {
  const accounts = new Map<string, { name: string | null; app: boolean }>();
  const see = (id: string, name: string | null, app: boolean) => {
    const known = accounts.get(id);
    if (!known) accounts.set(id, { name, app });
    else if (known.name === null) known.name = name;
  };
  // First the user objects of every issue, the first seen winning; then the names assignee items gave an account at the time.
  for (const { issue, histories } of run) {
    const { reporter, creator, assignee } = issue.fields;
    for (const user of [reporter, creator, assignee, ...histories.map((h) => h.author)])
      if (user) see(user.accountId, nameOf(user.displayName), user.accountType === 'app');
  }
  for (const { histories } of run)
    for (const history of histories)
      for (const item of history.items.filter((i) => fieldOf(i) === 'assignee')) {
        if (item.from !== null) see(item.from, nameOf(item.fromString), false);
        if (item.to !== null) see(item.to, nameOf(item.toString), false);
      }
  const missing = ({ issue, histories }: (typeof run)[number]) =>
    histories.some((h) => h.author === null) ||
    (issue.fields.reporter === null && issue.fields.creator === null);
  if (run.some(missing)) see(UNKNOWN_ACCOUNT, UNKNOWN_NAME, false);
  return new Map(
    [...accounts].map(([id, { name, app }]) => [id, { name: name ?? UNKNOWN_NAME, app }]),
  );
}

// The accounts of one issue.
export const accountsOf = (issue: JiraIssue, histories: readonly JiraHistory[]) =>
  accountsOfRun([{ issue, histories }]);

// The text of an option or a number in the size field, as the report names it.
function sizeText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object' && 'value' in value && typeof value.value === 'string')
    return value.value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return '(not a value)';
}

// One issue as wilco rows, or the reason it is skipped. Pure.
export function mapIssue(
  issue: JiraIssue,
  histories: readonly JiraHistory[],
  context: MapContext,
): Mapped | { skipped: Finding[] } {
  const { project, people, sizeField } = context;
  const { fields } = issue;
  const skipped = { skipped: [{ kind: 'skipped_issue' as const, value: issue.key }] };
  const prefix = `${project.key}-`;
  const createdAt = jiraTime(fields.created);
  const updatedAt = jiraTime(fields.updated);
  const resolutionDate = fields.resolutiondate === null ? null : jiraTime(fields.resolutiondate);
  const times = histories.map((history) => jiraTime(history.created));
  if (
    !issue.key.startsWith(prefix) ||
    createdAt === null ||
    updatedAt === null ||
    (fields.resolutiondate !== null && resolutionDate === null) ||
    times.includes(null)
  )
    return skipped;

  const findings: Finding[] = [];
  const cutFields = new Set<string>();
  // Every Jira string passes through here before it is stored (decision 13).
  const text = (value: string, field: string) => {
    const cleaned = clean(value);
    if (cleaned.changed && !cutFields.has(field)) {
      cutFields.add(field);
      findings.push({ kind: 'cut', field });
    }
    return cleaned.text;
  };
  const cut = (field: string) => {
    if (!cutFields.has(field)) findings.push({ kind: 'cut', field });
    cutFields.add(field);
  };
  const mapped = (field: MappedField) => findings.push({ kind: 'mapped', field });
  const unmapped = (field: MappedField, value: string) =>
    findings.push({ kind: 'unmapped', field, value: clean(value).text });
  const person = (accountId: string): string => {
    const id = people.get(accountId);
    // matchPeople covers every account accountsOf names; a gap is a bug, not data.
    if (id === undefined) throw new Error('An account was not matched to a person.');
    return id;
  };
  const statusNamed = (name: string) => project.statuses.find((s) => same(s.name, name));
  const typeNamed = (name: string) => project.types.find((t) => same(t.name, name));
  const priorityNamed = (name: string) => PRIORITIES.find((p) => same(p, name));
  const sizeNamed = (name: string) => SIZES.find((s) => same(s, name));
  const resolutionNamed = (name: string) =>
    project.statuses.flatMap((s) => s.resolutions).find((r) => same(r, name));

  // The current state (decision 13).
  let status = statusNamed(fields.status.name);
  let statusFound = status !== undefined;
  status ??=
    project.statuses.find(
      (s) => s.category === (CATEGORIES.get(fields.status.statusCategory.key) ?? 'todo'),
    ) ?? project.statuses[0];
  if (status === undefined) return skipped;
  const jiraResolution = fields.resolution?.name ?? null;
  let resolution: string | null = null;
  if (status.resolutions.length > 0) {
    // A status with a resolution list always holds one of its entries, as transition() keeps it; else the issue goes to a plain done status.
    resolution =
      jiraResolution === null
        ? null
        : (status.resolutions.find((r) => same(r, jiraResolution)) ?? null);
    if (resolution === null) {
      status = project.statuses.find((s) => s.category === 'done' && s.resolutions.length === 0);
      if (status === undefined) return skipped;
      statusFound = false;
      unmapped('resolution', jiraResolution ?? '(none)');
    } else mapped('resolution');
  } else if (jiraResolution !== null) unmapped('resolution', jiraResolution);
  if (statusFound) mapped('status');
  else unmapped('status', fields.status.name);

  let type = typeNamed(fields.issuetype.name);
  if (type) mapped('type');
  else {
    unmapped('type', fields.issuetype.name);
    type = project.types.find((t) => t.level === 'standard') ?? project.types[0];
    if (type === undefined) return skipped;
  }

  let priority = fields.priority === null ? undefined : priorityNamed(fields.priority.name);
  if (priority) mapped('priority');
  else {
    unmapped('priority', fields.priority?.name ?? '(none)');
    priority = 'medium';
  }

  let size: Size | null = null;
  const jiraSize =
    sizeField === null || !Object.hasOwn(fields, sizeField) ? null : sizeText(fields[sizeField]);
  if (jiraSize !== null) {
    size = sizeNamed(jiraSize) ?? null;
    if (size) mapped('size');
    else unmapped('size', jiraSize);
  }

  const fullTitle = text(fields.summary, 'title').trim();
  const title = codePoints(fullTitle, TITLE_LIMIT);
  if (title !== fullTitle) cut('title');
  const labelsOf = (raw: readonly string[]): string[] => {
    const labels: string[] = [];
    for (const label of raw) {
      const whole = text(label, 'labels').trim();
      const short = codePoints(whole, LABEL_LIMIT);
      if (short !== whole) cut('labels');
      if (short !== '' && !labels.includes(short)) labels.push(short);
    }
    if (labels.length > LABELS_LIMIT) cut('labels');
    return labels.slice(0, LABELS_LIMIT);
  };
  const labels = labelsOf(fields.labels);

  const adf = adfToMarkdown(fields.description);
  for (const node of adf.unknownNodes) findings.push({ kind: 'unknown_adf_node', value: node });
  const description = text(adf.markdown, 'description');
  if (description.length > DESCRIPTION_LIMIT) findings.push({ kind: 'long_description' });

  // Decision 11: the creation is the creator's, the issue the reporter's.
  const creatorAccount = (fields.creator ?? fields.reporter)?.accountId ?? UNKNOWN_ACCOUNT;
  const reporterAccount = (fields.reporter ?? fields.creator)?.accountId ?? UNKNOWN_ACCOUNT;
  const events: ImportedEvent[] = [
    {
      externalId: `${issue.id}:created`,
      request: `${issue.id}:created`,
      occurredAt: createdAt,
      actorId: person(creatorAccount),
      kind: 'created',
      field: null,
      oldValue: null,
      newValue: null,
      oldDisplay: null,
      newDisplay: null,
      meta: {},
    },
  ];

  // One side of a lookup field: the wilco value and its display when mapped, else Jira's text as display only (decision 12).
  type Side = { value: unknown; display: string | null };
  const lookup = <T>(
    jiraText: string | null,
    field: MappedField,
    find: (name: string) => T | undefined,
    value: (found: T) => unknown,
    display: (found: T) => string,
    onUnmapped: () => void,
  ): Side => {
    if (jiraText === null) return { value: null, display: null };
    const found = find(jiraText);
    if (found !== undefined) {
      mapped(field);
      return { value: value(found), display: display(found) };
    }
    unmapped(field, jiraText);
    onUnmapped();
    return { value: null, display: text(jiraText, field) };
  };

  const replayed = new Map<string, string | null>();
  let previous: string | null = null;
  histories.forEach((history, h) => {
    const occurredAt = times[h] as string;
    if (occurredAt < createdAt) findings.push({ kind: 'before_created' });
    if (occurredAt === previous) findings.push({ kind: 'same_instant' });
    previous = occurredAt;
    if (history.author === null) findings.push({ kind: 'missing_author' });
    const actorId = person(history.author?.accountId ?? UNKNOWN_ACCOUNT);

    history.items.forEach((item, index) => {
      const jiraField = fieldOf(item);
      if (jiraField !== null && REPLAYED.has(jiraField))
        replayed.set(jiraField, jiraField === 'assignee' ? item.to : item.toString);
      let displayOnly = false;
      const event = (
        kind: ImportedEvent['kind'],
        field: string,
        from: Side,
        to: Side,
        meta: Record<string, string> = {},
      ) => {
        if (displayOnly) findings.push({ kind: 'display_only', field });
        events.push({
          externalId: `${history.id}:${index}`,
          request: history.id,
          occurredAt,
          actorId,
          kind,
          field,
          oldValue: from.value,
          newValue: to.value,
          oldDisplay: from.display,
          newDisplay: to.display,
          meta,
        });
      };
      const sides = <T>(
        field: MappedField,
        find: (name: string) => T | undefined,
        value: (found: T) => unknown,
        display: (found: T) => string,
      ): [Side, Side] =>
        [item.fromString, item.toString].map((side) =>
          lookup(side, field, find, value, display, () => (displayOnly = true)),
        ) as [Side, Side];
      const plain = (side: string | null, field: string): Side => {
        const value = side === null ? null : text(side, field);
        return { value, display: value };
      };
      // Decision 12: the lists as Jira wrote them, cleaned only; the issue's own labels are the ones cut to the contract.
      const listOf = (side: string | null): Side => {
        const list = (side ?? '')
          .split(/\s+/)
          .filter((label) => label !== '')
          .map((label) => text(label, 'labels'));
        return { value: list, display: list.join(', ') };
      };

      switch (jiraField) {
        case 'status':
          event(
            'transitioned',
            'status',
            ...sides(
              'status',
              statusNamed,
              (s) => s.id,
              (s) => s.name,
            ),
          );
          return;
        case 'resolution':
          event(
            'field_changed',
            'resolution',
            ...sides(
              'resolution',
              resolutionNamed,
              (r) => r,
              (r) => r,
            ),
          );
          return;
        case 'priority':
          event(
            'field_changed',
            'priority',
            ...sides(
              'priority',
              priorityNamed,
              (p) => p,
              (p) => p,
            ),
          );
          return;
        case 'issuetype':
          event(
            'field_changed',
            'type',
            ...sides(
              'type',
              typeNamed,
              (t) => t.id,
              (t) => t.name,
            ),
          );
          return;
        case 'assignee': {
          const side = (accountId: string | null): Side => ({
            value: accountId === null ? null : person(accountId),
            display: null,
          });
          event('field_changed', 'assignee', side(item.from), side(item.to));
          return;
        }
        case 'summary':
          event(
            'field_changed',
            'title',
            plain(item.fromString, 'title'),
            plain(item.toString, 'title'),
          );
          return;
        case 'description': {
          // Jira's changelog holds wiki-style text, not Markdown (facts §4): kept as the value, shown as "changed the description".
          const side = (value: string | null): Side => ({
            value: value === null ? null : text(value, 'description'),
            display: null,
          });
          findings.push({ kind: 'description_text' });
          event('field_changed', 'description', side(item.fromString), side(item.toString), {
            format: 'jira_text',
          });
          return;
        }
        case 'labels':
          event('field_changed', 'labels', listOf(item.fromString), listOf(item.toString));
          return;
        default:
          if (sizeField !== null && jiraField === sizeField) {
            event(
              'field_changed',
              'size',
              ...sides(
                'size',
                sizeNamed,
                (s) => s,
                (s) => s,
              ),
            );
            return;
          }
          findings.push({
            kind: 'ignored_field',
            field: clean(item.field ?? item.fieldId ?? '?').text,
          });
      }
    });
  });

  // Decision 19: where the changelog does not land on the value Jira sends now, it does not tell the whole story.
  const current: Readonly<Record<string, string | null>> = {
    status: fields.status.name,
    resolution: jiraResolution,
    priority: fields.priority?.name ?? null,
    issuetype: fields.issuetype.name,
    summary: fields.summary,
    assignee: fields.assignee?.accountId ?? null,
  };
  for (const [jiraField, last] of replayed)
    if (last !== current[jiraField])
      findings.push({ kind: 'replay_mismatch', field: REPLAYED.get(jiraField) ?? jiraField });
  if (fields.parent != null) findings.push({ kind: 'parent_skipped' });

  return {
    issue: {
      externalId: issue.id,
      number: Number(issue.key.slice(prefix.length)),
      title,
      description,
      typeId: type.id,
      statusId: status.id,
      resolution,
      resolvedAt: status.category === 'done' ? (resolutionDate ?? updatedAt) : null,
      priority,
      labels,
      size,
      reporterId: person(reporterAccount),
      assigneeId: fields.assignee === null ? null : person(fields.assignee.accountId),
      createdAt,
      updatedAt,
    },
    events,
    findings,
  };
}
