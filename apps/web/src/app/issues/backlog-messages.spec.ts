import { backSentence, undoMessage } from './backlog-messages';

describe('backSentence', () => {
  it('names the column or list an Undo went back to, or the card or row above it in the same one', () => {
    expect(backSentence('FLT-441', false, 'FLT-438', 'To do')).toBe('Moved FLT-441 back to To do.');
    expect(backSentence('FLT-441', false, null, 'Sprint 14')).toBe(
      'Moved FLT-441 back to Sprint 14.',
    );
    expect(backSentence('FLT-441', false, null, null)).toBe('Moved FLT-441 back to the backlog.');
    expect(backSentence('FLT-441', true, 'FLT-438', 'To do')).toBe(
      'Moved FLT-441 back below FLT-438.',
    );
    expect(backSentence('FLT-441', true, null, null)).toBe('Moved FLT-441 back to the top.');
  });
});

describe('undoMessage', () => {
  it('says each refusal after the lead, and that the page was read again', () => {
    const names = { from: 'In progress', to: 'To do', resolution: 'Duplicate' };
    expect(undoMessage('moved', 'board', 'FLT-441')).toBe(
      'FLT-441 was not put back: it was moved meanwhile. The board was loaded again.',
    );
    expect(undoMessage('edited', 'backlog', 'FLT-441')).toBe(
      'FLT-441 was not put back: it was edited meanwhile, and Undo never overwrites a change. The backlog was loaded again.',
    );
    expect(undoMessage('place', 'board', 'FLT-441')).toBe(
      'FLT-441 was not put back: the order around its old place changed meanwhile. The board was loaded again.',
    );
    expect(undoMessage('not_allowed', 'board', 'FLT-441', names)).toBe(
      'FLT-441 was not put back: the workflow no longer leads from In progress back to To do. The board was loaded again.',
    );
    expect(undoMessage('resolution_invalid', 'board', 'FLT-441', { ...names, to: 'Closed' })).toBe(
      'FLT-441 was not put back: Closed no longer offers Duplicate. The board was loaded again.',
    );
    expect(undoMessage('resolution_required', 'board', 'FLT-441', names)).toBe(
      'FLT-441 was not put back: To do now asks for a resolution. The board was loaded again.',
    );
    expect(
      undoMessage('sprint_ended', 'backlog', 'FLT-441', { sprint: 'Sprint 14 has ended.' }),
    ).toBe('FLT-441 was not put back: Sprint 14 has ended. The backlog was loaded again.');
    expect(
      undoMessage('epic_gone', 'backlog', 'DSP-273', {
        epic: 'DSP-193 was deleted or is no longer an epic.',
      }),
    ).toBe(
      'DSP-273 was not put back: DSP-193 was deleted or is no longer an epic. The backlog was loaded again.',
    );
    expect(undoMessage('gone', 'board', 'FLT-441')).toBe(
      'FLT-441 was not put back: it is no longer there. The board was loaded again.',
    );
    expect(undoMessage('forbidden', 'board', 'FLT-441')).toBe(
      'FLT-441 was not put back. You can no longer move cards in this project.',
    );
    expect(undoMessage('forbidden', 'backlog', 'FLT-441')).toBe(
      'FLT-441 was not put back. You can no longer plan in this project.',
    );
    expect(undoMessage('archived', 'backlog', 'FLT-441')).toBe(
      'FLT-441 was not put back. This project is archived.',
    );
  });
});
