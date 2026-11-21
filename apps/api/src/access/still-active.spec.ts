import type { CallerBinding } from './ability.js';
import { lostRights } from './still-active.js';

const org = (role: 'Owner' | 'Admin' | 'Member'): CallerBinding => ({
  scopeType: 'organisation',
  scopeId: 'o',
  role,
});
const in_ = (scopeId: string, role: 'Viewer' | 'Member' | 'Admin'): CallerBinding => ({
  scopeType: 'project',
  scopeId,
  role,
});

describe('lostRights', () => {
  it.each<[string, CallerBinding[], CallerBinding[], boolean]>([
    [
      'nothing changed',
      [org('Member'), in_('p', 'Member')],
      [org('Member'), in_('p', 'Member')],
      false,
    ],
    ['the organisation role was lowered', [org('Admin')], [org('Member')], true],
    ['the organisation role is gone', [org('Member')], [], true],
    [
      'the binding here was lowered',
      [org('Member'), in_('p', 'Member')],
      [org('Member'), in_('p', 'Viewer')],
      true,
    ],
    ['the binding here is gone', [org('Member'), in_('p', 'Member')], [org('Member')], true],
    ['a raise', [org('Member'), in_('p', 'Viewer')], [org('Owner'), in_('p', 'Admin')], false],
    ['a binding added', [org('Member')], [org('Member'), in_('p', 'Viewer')], false],
  ])('%s', (_name, before, now, lost) => {
    expect(lostRights(before, now, 'p')).toBe(lost);
  });
  it('ignores a change in another project', () => {
    expect(lostRights([org('Member'), in_('q', 'Admin')], [org('Member')], 'p')).toBe(false);
  });
  it('checks every project of a list, as a token limit names them, and none outside it', () => {
    const before = [org('Member'), in_('p', 'Viewer'), in_('q', 'Viewer'), in_('r', 'Viewer')];
    expect(lostRights(before, [org('Member'), in_('p', 'Viewer')], ['p', 'q'])).toBe(true);
    expect(
      lostRights(before, [org('Member'), in_('p', 'Viewer'), in_('q', 'Viewer')], ['p', 'q']),
    ).toBe(false);
    expect(lostRights(before, [org('Member')], [])).toBe(false);
  });
});
