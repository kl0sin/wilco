import { type Finding, renderReport, unmappedCount } from './findings.js';

const RUN = {
  runId: '019aa0c0-0000-7000-8000-000000000001',
  projectKey: 'FLT',
  replay: false,
  counts: { issues: 5, events: 22, skipped: 1, placeholders: 2 },
};

describe('renderReport', () => {
  it('writes every section, numbers first, rows by count', () => {
    const findings: Finding[] = [
      { kind: 'mapped', field: 'status' },
      { kind: 'mapped', field: 'status' },
      { kind: 'unmapped', field: 'status', value: 'Blocked' },
      { kind: 'unmapped', field: 'size', value: '3' },
      { kind: 'unmapped', field: 'size', value: '3' },
      { kind: 'unmapped', field: 'size', value: '2' },
      { kind: 'mapped', field: 'person' },
      { kind: 'matched_person', value: 'Anna K.' },
      { kind: 'placeholder', value: 'Jan S.' },
      { kind: 'app_account', value: 'Automation for Jira' },
      { kind: 'ignored_field', field: 'Sprint' },
      { kind: 'ignored_field', field: 'Rank' },
      { kind: 'ignored_field', field: 'Sprint' },
      { kind: 'display_only', field: 'size' },
      { kind: 'description_text' },
      { kind: 'replay_mismatch', field: 'priority' },
      { kind: 'missing_author' },
      { kind: 'unknown_adf_node', value: 'futureWidget' },
      { kind: 'skipped_issue', value: 'HRB-1' },
      { kind: 'parent_skipped' },
    ];
    expect(renderReport({ ...RUN, findings })).toBe(
      [
        '# Import of FLT, run 019aa0c0-0000-7000-8000-000000000001',
        'Fetched from Jira. Issues written: 5. History rows written: 22. Issues skipped: 1. Placeholder people created: 2.',
        'The Fields and Values tables, and the unmapped number of the audit entry, count every issue read, including issues already imported and issues the database refused.',
        '## Fields\n\n| Field | Mapped | Unmapped |\n| --- | --- | --- |\n| size | 0 | 3 |\n| status | 2 | 1 |\n| person | 1 | 0 |',
        '## Values that could not be mapped\n\n| Field | Value | Times |\n| --- | --- | --- |\n| size | 3 | 2 |\n| size | 2 | 1 |\n| status | Blocked | 1 |',
        '## No home in issue_event\n\n| Jira field | Items |\n| --- | --- |\n| Sprint | 2 |\n| Rank | 1 |',
        '## People\n\n| Account | Kind |\n| --- | --- |\n| Anna K. | wilco person |\n| Automation for Jira | app account, placeholder |\n| Jan S. | placeholder |',
        '## What looked wrong in issue_event\n\n| Observation | Times |\n| --- | --- |\n| ignored_field | 3 |\n| description_text | 1 |\n| display_only size | 1 |\n| missing_author | 1 |\n| parent_skipped | 1 |\n| replay_mismatch priority | 1 |',
        '## Rich text\n\n| Unknown node | Times |\n| --- | --- |\n| futureWidget | 1 |',
        '## Issues skipped\n\n- HRB-1',
      ].join('\n\n') + '\n',
    );
  });

  it('says "none" for an empty section and names a replay', () => {
    const text = renderReport({
      ...RUN,
      replay: true,
      counts: { issues: 0, events: 0, skipped: 0, placeholders: 0 },
      findings: [],
    });
    expect(text).toContain(
      'Replayed from the run folder. Issues written: 0. History rows written: 0.',
    );
    expect(text.match(/\n\nNone\.\n/g)).toHaveLength(7);
  });

  it('counts unmapped values for the audit entry', () => {
    expect(
      unmappedCount([
        { kind: 'unmapped', field: 'size', value: '3' },
        { kind: 'mapped', field: 'size' },
        { kind: 'unmapped', field: 'status', value: 'x' },
      ]),
    ).toBe(2);
  });

  it('keeps a cell on one line, with no control character and no column break', () => {
    const text = renderReport({
      ...RUN,
      findings: [
        { kind: 'unmapped', field: 'status', value: 'In\u001b[31m|Red\nNext' },
        { kind: 'skipped_issue', value: 'FLT-9\u001b[2J\r\n| x' },
      ],
    });
    expect(text).toContain('| status | In \\[31m\\|Red Next | 1 |');
    expect(text).toContain('## Issues skipped\n\n- FLT-9 \\[2J  \\| x\n');
    expect(text).not.toMatch(/(?!\n)\p{Cc}/u);
  });

  // A Jira user chooses their display name, and the report may be opened in a Markdown preview: no remote image, no link, no reordered text (review finding).
  it('keeps a cell plain text: no HTML, no link, no code span, no bidi control', () => {
    const text = renderReport({
      ...RUN,
      findings: [
        { kind: 'placeholder', value: '<img src="https://attacker.example.net/p.png">Anna' },
        { kind: 'unmapped', field: 'status', value: '[click](javascript:alert(1)) `x` a\\' },
        { kind: 'placeholder', value: 'Tom\u202e.R moT\u200b' },
      ],
    });
    expect(text).toContain(
      '| \\<img src="https://attacker.example.net/p.png"\\>Anna | placeholder |',
    );
    expect(text).toContain('| status | \\[click\\](javascript:alert(1)) \\`x\\` a\\\\ | 1 |');
    expect(text).toContain('| Tom .R moT  | placeholder |');
    expect(text).not.toMatch(/\p{Cf}/u);
  });

  it('lists an ambiguous name, every observation with its field, and several skipped issues', () => {
    const text = renderReport({
      ...RUN,
      findings: [
        { kind: 'ambiguous_person', value: 'Piotr' },
        { kind: 'placeholder', value: 'Piotr' },
        { kind: 'cut', field: 'title' },
        { kind: 'before_created' },
        { kind: 'same_instant' },
        { kind: 'long_description' },
        { kind: 'issue_changed_since_first_import' },
        { kind: 'skipped_issue', value: 'FLT-4' },
        { kind: 'skipped_issue', value: 'FLT-9 (database refused: 23514)' },
      ],
    });
    expect(text).toContain('| Piotr | ambiguous name, placeholder |');
    expect(text).toContain(
      '| before_created | 1 |\n| cut title | 1 |\n| issue_changed_since_first_import | 1 |\n| long_description | 1 |\n| same_instant | 1 |',
    );
    expect(text).toContain('## Issues skipped\n\n- FLT-4\n- FLT-9 (database refused: 23514)\n');
  });
});
