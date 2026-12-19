import { describe, expect, it } from 'vitest';
import {
  changeFieldSchema,
  configChangeSchema,
  customValuesPatchSchema,
  reorderSchema,
  retireSchema,
  setProjectFieldSchema,
  updateIssueSchema,
  updateOrganisationSchema,
  updateProjectSchema,
  workflowSchema,
} from './index.js';

const ID = '019aa0c0-0000-7000-8000-000000000001';
const codes = (result: {
  success: boolean;
  error?: { issues: { code: string; path: PropertyKey[] }[] };
}) => result.error?.issues.map((issue) => [issue.path.join('.'), issue.code]) ?? [];

describe('settings contracts', () => {
  it('trims a project name and refuses an empty one', () => {
    expect(updateProjectSchema.parse({ version: 3, name: '  Fleet  ' })).toEqual({
      version: 3,
      name: 'Fleet',
    });
    expect(codes(updateProjectSchema.safeParse({ version: 3, name: '  ' }))).toEqual([
      ['name', 'too_small'],
    ]);
  });
  it('refuses a body without a version, and any unknown key', () => {
    expect(codes(retireSchema.safeParse({ moveTo: ID }))).toEqual([['version', 'invalid_type']]);
    expect(codes(reorderSchema.safeParse({ version: 1, ids: [ID], extra: 1 }))).toEqual([
      ['', 'unrecognized_keys'],
    ]);
  });
  it('changes a project to any of the three visibilities, and a change says it from and to', () => {
    for (const visibility of ['organisation', 'organisation_read', 'private'])
      expect(updateProjectSchema.parse({ version: 3, visibility }).visibility).toBe(visibility);
    expect(codes(updateProjectSchema.safeParse({ version: 3, visibility: 'public' }))).toEqual([
      ['visibility', 'invalid_value'],
    ]);
  });
  it('lower-cases ids', () => {
    expect(reorderSchema.parse({ version: 1, ids: [ID.toUpperCase()] }).ids).toEqual([ID]);
  });
  it("takes a workflow target from 'any' or from a list", () => {
    expect(
      workflowSchema.parse({ version: 1, targets: [{ toStatusId: ID, from: 'any' }] }).targets[0]
        ?.from,
    ).toBe('any');
    expect(
      workflowSchema.parse({ version: 1, targets: [{ toStatusId: ID, from: [] }] }).targets[0]
        ?.from,
    ).toEqual([]);
    expect(
      workflowSchema.safeParse({ version: 1, targets: [{ toStatusId: ID, from: 'all' }] }).success,
    ).toBe(false);
  });
  it('takes null typeIds for every type and refuses an empty list', () => {
    expect(
      setProjectFieldSchema.safeParse({ version: 1, enabled: true, required: false, typeIds: null })
        .success,
    ).toBe(true);
    expect(
      setProjectFieldSchema.safeParse({ version: 1, enabled: true, required: false, typeIds: [] })
        .success,
    ).toBe(false);
  });
  it('takes options with or without an id, and needs retired on each', () => {
    expect(
      changeFieldSchema.safeParse({
        version: 1,
        options: [{ label: 'Northwind', color: 'st-review', retired: false }],
      }).success,
    ).toBe(true);
    expect(
      changeFieldSchema.safeParse({
        version: 1,
        options: [{ label: 'Northwind', color: 'st-review' }],
      }).success,
    ).toBe(false);
    expect(
      changeFieldSchema.safeParse({
        version: 1,
        options: [{ label: 'Northwind', color: '#00f', retired: false }],
      }).success,
    ).toBe(false);
  });
  it('takes custom values by field id, null to clear, at most 50', () => {
    expect(
      updateIssueSchema.parse({ version: 2, customValues: { [ID]: null } }).customValues,
    ).toEqual({ [ID]: null });
    expect(
      updateIssueSchema.safeParse({ version: 2, customValues: { 'not-an-id': 'x' } }).success,
    ).toBe(false);
    expect(
      updateIssueSchema.safeParse({
        version: 2,
        customValues: { [ID]: Number.POSITIVE_INFINITY },
      }).success,
    ).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: 51 }, (_, i) => [
        `019aa0c0-0000-7000-8000-${String(i).padStart(12, '0')}`,
        'x',
      ]),
    );
    expect(customValuesPatchSchema.safeParse(many).success).toBe(false);
  });
  it.each([
    ['a 2,001-character text', 'x'.repeat(2001)],
    ['a text with a NUL', 'a\u0000b'],
    ['21 option ids', Array.from({ length: 21 }, () => ID)],
    ['an option id with a NUL', [ID, '\u0000']],
    ['a 2,001-character item', ['x'.repeat(2001)]],
  ])('refuses %s as a custom value', (_name, value) => {
    expect(customValuesPatchSchema.safeParse({ [ID]: value }).success).toBe(false);
  });
  it('takes the longest text and the most option ids a custom value may hold', () => {
    const longest = { [ID]: 'x'.repeat(2000) };
    const most = { [ID]: Array.from({ length: 20 }, () => ID) };
    expect(customValuesPatchSchema.parse(longest)).toEqual(longest);
    expect(customValuesPatchSchema.parse(most)).toEqual(most);
  });
  it('trims an organisation name, writes a zone as the runtime spells it, and refuses one it does not know', () => {
    expect(
      updateOrganisationSchema.parse({
        version: 1,
        name: ' Depot floor ',
        timeZone: 'europe/warsaw',
      }),
    ).toEqual({ version: 1, name: 'Depot floor', timeZone: 'Europe/Warsaw' });
    expect(updateOrganisationSchema.parse({ version: 1, timeZone: 'Etc/UTC' }).timeZone).toBe(
      'UTC',
    );
    expect(
      codes(
        updateOrganisationSchema.safeParse({
          version: 1,
          name: ' ',
          timeZone: 'Mars/Olympus',
        }),
      ),
    ).toEqual([
      ['name', 'too_small'],
      ['timeZone', 'custom'],
    ]);
    expect(
      codes(updateOrganisationSchema.safeParse({ version: 1, name: 'x'.repeat(101) })),
    ).toEqual([['name', 'too_big']]);
    expect(codes(updateOrganisationSchema.safeParse({ version: 1, timeZone: '' }))).toEqual([
      ['timeZone', 'custom'],
    ]);
    expect(codes(updateOrganisationSchema.safeParse({ name: 'Depot floor' }))).toEqual([
      ['version', 'invalid_type'],
    ]);
    expect(
      codes(updateOrganisationSchema.safeParse({ version: 1, settings: { timeZone: 'UTC' } })),
    ).toEqual([['', 'unrecognized_keys']]);
  });
});

describe('the changes list', () => {
  const entry = {
    id: '41',
    occurredAt: '2026-11-27T10:00:00.000Z',
    actor: { id: ID, name: 'Anna K.', image: null },
    subject: null,
    movedTo: null,
    fields: [],
    from: null,
    to: null,
    enabled: null,
    required: null,
  };
  it('carries the view a board’s default was made from, its fields by name', () => {
    const view = {
      columns: ['health', `field:${ID}`],
      group: `field:${ID}`,
      sort: `field:${ID}:reverse`,
      fields: { [ID]: { name: 'Effort', type: 'select', scale: true } },
    };
    const made = { ...entry, action: 'board_view_default_changed', view };
    expect(configChangeSchema.parse(made)).toEqual(made);
    expect(
      configChangeSchema.parse({ ...entry, action: 'workflow_changed', view: null }).view,
    ).toBe(null);
  });
});
