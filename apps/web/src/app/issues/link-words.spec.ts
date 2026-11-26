import type { LinkAs } from '@wilco/contracts';
import { issueLink } from './testing';
import {
  LINK_GROUPS,
  LINK_ORDER,
  PILL_ORDER,
  PILL_WORDS,
  linkRefused,
  linked,
  linkedAgain,
  nothingMatches,
  reasonLinked,
  reasonNote,
  REASON_ARCHIVED,
  REASON_READ_ONLY,
  REASON_SELF,
  removed,
  undoNotSaved,
  undoRefused,
  unlinkRefused,
} from './link-words';

const ALL: readonly LinkAs[] = ['blocked_by', 'blocks', 'duplicates', 'duplicated_by', 'relates'];
const other = issueLink('DSP-212', 'blocks');

describe('link words', () => {
  it('names the five groups in the page order, Blocked by first', () => {
    expect(LINK_ORDER).toEqual(ALL);
    expect(LINK_ORDER.map((as) => LINK_GROUPS[as])).toEqual([
      'Blocked by',
      'Blocks',
      'Duplicates',
      'Duplicated by',
      'Relates to',
    ]);
  });

  it("words the picker's pills in the prototype's order", () => {
    expect(PILL_ORDER.map((as) => PILL_WORDS[as])).toEqual([
      'is blocked by',
      'blocks',
      'relates to',
      'duplicates',
      'is duplicated by',
    ]);
    expect([...PILL_ORDER].sort()).toEqual([...ALL].sort());
  });

  it("says each result's reason, the wording whole in each sentence", () => {
    expect([REASON_SELF, REASON_ARCHIVED, REASON_READ_ONLY]).toEqual([
      'This issue',
      'Its project is archived',
      'You can only read it',
    ]);
    expect(ALL.map(reasonLinked)).toEqual([
      'Already linked: blocked by',
      'Already linked: blocks',
      'Already linked: duplicates',
      'Already linked: duplicated by',
      'Already linked: relates to',
    ]);
  });

  it('puts a refused option in the note line with its key', () => {
    expect([
      reasonNote('DSP-214', { kind: 'self' }),
      reasonNote('DPF-41', { kind: 'archived' }),
      reasonNote('DPF-41', { kind: 'read_only' }),
      ...ALL.map((as) => reasonNote('DSP-212', { kind: 'linked', as })),
    ]).toEqual([
      'DSP-214: this issue.',
      'DPF-41: its project is archived.',
      'DPF-41: you can only read it.',
      'DSP-212: already linked: blocked by.',
      'DSP-212: already linked: blocks.',
      'DSP-212: already linked: duplicates.',
      'DSP-212: already linked: duplicated by.',
      'DSP-212: already linked: relates to.',
    ]);
    expect(nothingMatches('zzq')).toBe('Nothing matches “zzq”.');
  });

  it('announces a link from this issue, in each wording', () => {
    expect(ALL.map((as) => linked(as, 'DSP-212'))).toEqual([
      'Linked: this issue is blocked by DSP-212.',
      'Linked: this issue blocks DSP-212.',
      'Linked: this issue duplicates DSP-212.',
      'Linked: this issue is duplicated by DSP-212.',
      'Linked: this issue relates to DSP-212.',
    ]);
  });

  it("words each refusal of a link for the note line, and leaves the toast's failure out", () => {
    expect([
      ...ALL.map((as) => linkRefused('DSP-212', { ok: false, reason: 'already_linked', as }, null)),
      linkRefused(
        'DSP-212',
        { ok: false, reason: 'link_loop', path: ['DSP-214', 'DSP-209', 'DSP-212'] },
        null,
      ),
      linkRefused('DSP-212', { ok: false, reason: 'link_loop_unchecked' }, null),
      linkRefused('DSP-212', { ok: false, reason: 'not_found' }, null),
      linkRefused('DSP-212', { ok: false, reason: 'forbidden' }, null),
      linkRefused('DPF-41', { ok: false, reason: 'archived' }, 'Depot floor'),
      linkRefused('DPF-41', { ok: false, reason: 'archived' }, null),
      linkRefused('DSP-212', { ok: false, reason: 'failed' }, null),
      linkRefused('DSP-212', { ok: false, reason: 'dropped' }, null),
    ]).toEqual([
      'DSP-212 is already linked: blocked by.',
      'DSP-212 is already linked: blocks.',
      'DSP-212 is already linked: duplicates.',
      'DSP-212 is already linked: duplicated by.',
      'DSP-212 is already linked: relates to.',
      'Not linked: it would close a loop of blockers (DSP-214, DSP-209, DSP-212).',
      'Not linked: its chain of blockers is too long to check.',
      'There is no such issue, or you cannot see it.',
      'You cannot change both of these issues.',
      'Depot floor is archived: its issues cannot be linked.',
      'Its project is archived: its issues cannot be linked.',
      'The link was not added. Try again.',
      null,
    ]);
  });

  it('words a remove and each of its refusals for the toast', () => {
    expect([
      removed('DSP-212'),
      unlinkRefused('DSP-212', { ok: false, reason: 'forbidden' }, null),
      unlinkRefused('DPF-41', { ok: false, reason: 'archived' }, 'Depot floor'),
      unlinkRefused('DPF-41', { ok: false, reason: 'archived' }, null),
      unlinkRefused('DSP-212', { ok: false, reason: 'link_replaced', link: other }, null),
      unlinkRefused('DSP-212', { ok: false, reason: 'link_not_found' }, null),
      unlinkRefused('DSP-212', { ok: false, reason: 'failed' }, null),
      unlinkRefused('DSP-212', { ok: false, reason: 'dropped' }, null),
    ]).toEqual([
      'Removed the link to DSP-212.',
      'You cannot change both of these issues.',
      'Depot floor is archived: its links cannot be changed.',
      'Its project is archived: its links cannot be changed.',
      'DSP-212 was linked again meanwhile.',
      'That link is no longer there.',
      'The link was not removed. Try again.',
      null,
    ]);
  });

  it('words an Undo put back, refused with the reason in the words of Linking, and not saved', () => {
    expect([
      linkedAgain('DSP-212'),
      undoRefused('DPF-41', { ok: false, reason: 'archived' }, 'Depot floor'),
      undoRefused('DSP-212', { ok: false, reason: 'forbidden' }, null),
      undoRefused(
        'DSP-212',
        { ok: false, reason: 'link_loop', path: ['DSP-214', 'DSP-212'] },
        null,
      ),
      undoNotSaved('DSP-212'),
      undoRefused('DSP-212', { ok: false, reason: 'failed' }, null),
      undoRefused('DSP-212', { ok: false, reason: 'dropped' }, null),
    ]).toEqual([
      'Linked DSP-212 again.',
      'The link to DPF-41 was not put back. Depot floor is archived: its issues cannot be linked.',
      'The link to DSP-212 was not put back. You cannot change both of these issues.',
      'The link to DSP-212 was not put back. Not linked: it would close a loop of blockers (DSP-214, DSP-212).',
      'The link to DSP-212 was not put back. Try again.',
      'The link to DSP-212 was not put back. Try again.',
      null,
    ]);
  });
});
