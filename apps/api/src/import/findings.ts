export type MappedField = 'status' | 'resolution' | 'type' | 'priority' | 'size' | 'person';
export type Finding =
  | { kind: 'mapped'; field: MappedField }
  | { kind: 'unmapped'; field: MappedField; value: string }
  | { kind: 'ignored_field' | 'display_only' | 'replay_mismatch' | 'cut'; field: string }
  | {
      kind:
        | 'description_text'
        | 'missing_author'
        | 'before_created'
        | 'same_instant'
        | 'parent_skipped'
        | 'long_description'
        | 'issue_changed_since_first_import';
    }
  | { kind: 'unknown_adf_node'; value: string }
  | {
      kind: 'skipped_issue' | 'placeholder' | 'ambiguous_person' | 'app_account' | 'matched_person';
      value: string;
    };

export type RunCounts = { issues: number; events: number; skipped: number; placeholders: number };

// Unmapped findings, the number the audit entry carries (decision 24).
export function unmappedCount(findings: readonly Finding[]): number {
  return findings.filter((finding) => finding.kind === 'unmapped').length;
}

// Every kind that has a section of its own; all other kinds are rows of "What looked wrong in issue_event" (decision 19).
const OWN_SECTION = new Set<Finding['kind']>([
  'mapped',
  'unmapped',
  'placeholder',
  'app_account',
  'ambiguous_person',
  'matched_person',
  'unknown_adf_node',
  'skipped_issue',
]);

// Jira users write these strings, the report reaches a terminal and may be opened in a Markdown preview: one line, no escape sequence or bidi control, no column break, and no HTML, link or code span (decision 21).
const cell = (text: string) =>
  text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[\\|<>[\]`]/g, '\\$&');
const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// How often each name occurs, most often first, then by name.
function tally(names: readonly string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].sort(([a, m], [b, n]) => n - m || byName(a, b));
}

function section(
  title: string,
  headers: readonly string[],
  rows: readonly (readonly (string | number)[])[],
): string {
  if (rows.length === 0) return `## ${title}\n\nNone.`;
  const line = (cells: readonly (string | number)[]) =>
    `| ${cells.map((c) => cell(String(c))).join(' | ')} |`;
  return [`## ${title}`, '', line(headers), line(headers.map(() => '---')), ...rows.map(line)].join(
    '\n',
  );
}

// The report the command prints and writes to report-<stamp>-<hex>.md. Pure; rows in each table sorted by count descending, then by name.
export function renderReport(input: {
  runId: string;
  projectKey: string;
  replay: boolean;
  counts: RunCounts;
  findings: readonly Finding[];
}): string {
  const { runId, projectKey, replay, counts, findings } = input;
  const fields = new Map<string, { mapped: number; unmapped: number }>();
  const unmapped: string[] = [];
  const ignored: string[] = [];
  const people = new Map<string, Set<string>>();
  const observations: string[] = [];
  const nodes: string[] = [];
  const skipped: string[] = [];
  const person = (name: string, reason: string) =>
    people.set(name, (people.get(name) ?? new Set()).add(reason));
  for (const finding of findings) {
    if (finding.kind === 'mapped' || finding.kind === 'unmapped') {
      const row = fields.get(finding.field) ?? { mapped: 0, unmapped: 0 };
      row[finding.kind]++;
      fields.set(finding.field, row);
      if (finding.kind === 'unmapped')
        unmapped.push(JSON.stringify([finding.field, finding.value]));
    } else if (finding.kind === 'placeholder') person(finding.value, 'placeholder');
    else if (finding.kind === 'app_account') person(finding.value, 'app account');
    else if (finding.kind === 'ambiguous_person') person(finding.value, 'ambiguous name');
    else if (finding.kind === 'matched_person') person(finding.value, 'wilco person');
    else if (finding.kind === 'unknown_adf_node') nodes.push(finding.value);
    else if (finding.kind === 'skipped_issue') skipped.push(finding.value);
    if (OWN_SECTION.has(finding.kind)) continue;
    if (finding.kind === 'ignored_field') ignored.push(finding.field);
    // Ignored items count together here; the "No home" table splits them per field.
    observations.push(
      'field' in finding && finding.kind !== 'ignored_field'
        ? `${finding.kind} ${finding.field}`
        : finding.kind,
    );
  }

  return (
    [
      `# Import of ${projectKey}, run ${runId}`,
      `${replay ? 'Replayed from the run folder.' : 'Fetched from Jira.'} Issues written: ${counts.issues}. History rows written: ${counts.events}. Issues skipped: ${counts.skipped}. Placeholder people created: ${counts.placeholders}.`,
      'The Fields and Values tables, and the unmapped number of the audit entry, count every issue read, including issues already imported and issues the database refused.',
      section(
        'Fields',
        ['Field', 'Mapped', 'Unmapped'],
        [...fields]
          .sort(([a, m], [b, n]) => n.unmapped - m.unmapped || n.mapped - m.mapped || byName(a, b))
          .map(([field, row]) => [field, row.mapped, row.unmapped]),
      ),
      section(
        'Values that could not be mapped',
        ['Field', 'Value', 'Times'],
        tally(unmapped).map(([pair, times]) => [...(JSON.parse(pair) as [string, string]), times]),
      ),
      section('No home in issue_event', ['Jira field', 'Items'], tally(ignored)),
      section(
        'People',
        ['Account', 'Kind'],
        [...people]
          .sort(([a], [b]) => byName(a, b))
          // Every app account and ambiguous name gets a placeholder (decision 16); a wilco person is the one account of that name matched, listed so the operator sees who history will name.
          .map(([name, reasons]) => [
            name,
            [...reasons]
              .filter((r) => r !== 'placeholder')
              .concat(reasons.has('wilco person') && reasons.size === 1 ? [] : ['placeholder'])
              .join(', '),
          ]),
      ),
      section('What looked wrong in issue_event', ['Observation', 'Times'], tally(observations)),
      section('Rich text', ['Unknown node', 'Times'], tally(nodes)),
      `## Issues skipped\n\n${skipped.length === 0 ? 'None.' : skipped.map((key) => `- ${cell(key)}`).join('\n')}`,
    ].join('\n\n') + '\n'
  );
}
