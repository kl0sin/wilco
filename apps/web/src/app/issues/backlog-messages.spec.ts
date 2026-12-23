import {
  backSentence,
  dragWords,
  edgeSentence,
  joinSentence,
  moveSentence,
  topLabel,
  undoMessage,
} from './backlog-messages';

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
      undoMessage('sprints_off', 'board', 'YRD-4', {
        sprint: 'Yard check does not use sprints. A project Admin turns them on in Settings.',
      }),
    ).toBe(
      'YRD-4 was not put back: Yard check does not use sprints. A project Admin turns them on in Settings. The board was loaded again.',
    );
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

describe('the words of a move', () => {
  const G = 'Driver app works offline in tunnels and car parks';

  describe('unfiltered, as today', () => {
    it('says the drag, the toast and the Undo as before', () => {
      expect(dragWords(null, { whole: false, above: 'DSP-233' }, true)).toBe('Into this sprint');
      expect(dragWords({ epic: null }, { whole: false, below: 'DSP-251' }, false)).toBe(
        'Leaves its epic',
      );
      expect(dragWords(null, { whole: false, above: 'DSP-228' }, false)).toBe('After DSP-228');
      expect(dragWords(null, { whole: false, below: 'DSP-214' }, false)).toBe('Before DSP-214');
      expect(dragWords({ epic: 'Depot handover' }, { whole: false, below: 'DSP-256' }, false)).toBe(
        'Joins Depot handover, above DSP-256',
      );
      expect(dragWords({ epic: 'Billing export' }, { whole: true }, false)).toBe(
        'Joins Billing export, keeps its place',
      );
      expect(moveSentence('DSP-273', false, { after: 'DSP-233' }, 'Sprint 15')).toBe(
        'Moved DSP-273 to Sprint 15.',
      );
      expect(moveSentence('DSP-273', false, { at: 'top' }, null)).toBe(
        'Moved DSP-273 to the backlog.',
      );
      expect(moveSentence('DSP-228', true, { at: 'top' }, null)).toBe('Moved DSP-228 to the top.');
      expect(moveSentence('DSP-228', true, { before: 'DSP-214' }, null)).toBe(
        'Moved DSP-228 above DSP-214.',
      );
      expect(joinSentence('DSP-273', null, { before: 'DSP-251' })).toBe('DSP-273 left its epic.');
      expect(joinSentence('DSP-273', 'Billing export', {})).toBe(
        'DSP-273 joined Billing export, at its place in your order.',
      );
      expect(backSentence('DSP-273', true, null, null)).toBe('Moved DSP-273 back to the top.');
      expect(backSentence('DSP-273', true, null, null, false, 'DSP-214')).toBe(
        'Moved DSP-273 back to the top.',
      );
    });

    it('says the edges of a list and a group, and labels the first-row item To the top', () => {
      expect(edgeSentence('DSP-228', true, null, false)).toBe('DSP-228 is already at the top.');
      expect(edgeSentence('DSP-228', false, null, true)).toBe('DSP-228 is already at the bottom.');
      expect(edgeSentence('DSP-228', true, G, false)).toBe(
        `DSP-228 is already at the top of ${G}. Move to sends it to another epic.`,
      );
      expect(edgeSentence('DSP-228', false, G, true)).toBe(
        `DSP-228 is the last row shown of ${G}. Show more shows the rows after it.`,
      );
      expect(edgeSentence('DSP-228', false, G, false)).toBe(
        `DSP-228 is already at the bottom of ${G}. Move to sends it to another epic.`,
      );
      expect(topLabel({ before: 'DSP-214' })).toBe('To the top');
      expect(topLabel({ at: 'top' })).toBe('To the top');
    });
  });

  describe('under a filter, naming the row the request is anchored to', () => {
    it('says a drag into a planned sprint by its name and its anchor, or its bottom', () => {
      const into = { into: 'Sprint 15' };
      expect(dragWords(null, { whole: false, above: 'DSP-233' }, true, into)).toBe(
        'Into Sprint 15, after DSP-233',
      );
      expect(dragWords(null, { whole: false, below: 'DSP-214' }, true, into)).toBe(
        'Into Sprint 15, before DSP-214',
      );
      expect(dragWords(null, { whole: false }, true, into)).toBe('Into Sprint 15, at its bottom');
      // The folded active sprint is named by nothing: as today.
      expect(dragWords(null, { whole: false }, true, {})).toBe('Into this sprint');
    });

    it('says a sprint’s row back into the backlog by its anchor, One list’s top or its place', () => {
      expect(dragWords(null, { whole: false, above: 'DSP-228' }, false, { back: 'one' })).toBe(
        'To the backlog, after DSP-228',
      );
      expect(dragWords(null, { whole: false, below: 'DSP-214' }, false, { back: 'one' })).toBe(
        'To the backlog, before DSP-214',
      );
      expect(dragWords(null, { whole: false }, false, { back: 'one' })).toBe(
        'To the backlog, at its top',
      );
      expect(dragWords(null, { whole: false }, false, { back: 'group' })).toBe(
        'To the backlog, keeps its place',
      );
      expect(dragWords(null, { whole: true }, false, { back: 'group' })).toBe(
        'To the backlog, keeps its place',
      );
    });

    it('says a row leaving its epic by the row below, the row above, or its place', () => {
      expect(dragWords({ epic: null }, { whole: false, below: 'DSP-251' }, false, {})).toBe(
        'Leaves its epic, above DSP-251',
      );
      expect(dragWords({ epic: null }, { whole: false, above: 'DSP-268' }, false, {})).toBe(
        'Leaves its epic, below DSP-268',
      );
      expect(dragWords({ epic: null }, { whole: true, below: 'DSP-251' }, false, {})).toBe(
        'Leaves its epic, keeps its place',
      );
      expect(dragWords({ epic: null }, { whole: false }, false, {})).toBe(
        'Leaves its epic, keeps its place',
      );
    });

    it('says a sprint’s own rows by their neighbour, as the backlog’s lists, and joins as today', () => {
      expect(dragWords(null, { whole: false, above: 'DSP-233' }, false, {})).toBe('After DSP-233');
      expect(dragWords(null, { whole: false, below: 'DSP-214' }, false, {})).toBe('Before DSP-214');
      expect(
        dragWords({ epic: 'Depot handover' }, { whole: false, below: 'DSP-256' }, false, {}),
      ).toBe('Joins Depot handover, above DSP-256');
    });

    it('toasts a move into a sprint or the backlog with its anchor or its end', () => {
      expect(moveSentence('DSP-273', false, { after: 'DSP-233' }, 'Sprint 15', true)).toBe(
        'Moved DSP-273 to Sprint 15, below DSP-233.',
      );
      expect(moveSentence('DSP-273', false, { before: 'DSP-214' }, 'Sprint 15', true)).toBe(
        'Moved DSP-273 to Sprint 15, above DSP-214.',
      );
      expect(moveSentence('DSP-273', false, { at: 'bottom' }, 'Sprint 15', true)).toBe(
        'Moved DSP-273 to Sprint 15, at its bottom.',
      );
      expect(moveSentence('DSP-273', false, { after: 'DSP-228' }, null, true)).toBe(
        'Moved DSP-273 to the backlog, below DSP-228.',
      );
      expect(moveSentence('DSP-273', false, { before: 'DSP-214' }, null, true)).toBe(
        'Moved DSP-273 to the backlog, above DSP-214.',
      );
      expect(moveSentence('DSP-273', false, { at: 'top' }, null, true)).toBe(
        'Moved DSP-273 to the backlog, at its top.',
      );
      expect(moveSentence('DSP-273', false, {}, null, true)).toBe(
        'Moved DSP-273 to the backlog, at its place in your order.',
      );
      // Within a list, as today.
      expect(moveSentence('DSP-228', true, { at: 'top' }, null, true)).toBe(
        'Moved DSP-228 to the top.',
      );
      expect(moveSentence('DSP-273', true, { after: 'DSP-228' }, null, true)).toBe(
        'Moved DSP-273 below DSP-228.',
      );
    });

    it('toasts a row leaving its epic with its anchor or its place', () => {
      expect(joinSentence('DSP-273', null, { before: 'DSP-251' }, true)).toBe(
        'DSP-273 left its epic, above DSP-251.',
      );
      expect(joinSentence('DSP-273', null, { after: 'DSP-268' }, true)).toBe(
        'DSP-273 left its epic, below DSP-268.',
      );
      expect(joinSentence('DSP-273', null, {}, true)).toBe(
        'DSP-273 left its epic, at its place in your order.',
      );
      expect(joinSentence('DSP-273', 'Depot handover', { before: 'DSP-256' }, true)).toBe(
        'DSP-273 joined Depot handover, above DSP-256.',
      );
    });

    it('says an Undo with no shown row above by the shown row below, or its place', () => {
      expect(backSentence('DSP-273', true, null, null, true, 'DSP-214')).toBe(
        'Moved DSP-273 back above DSP-214.',
      );
      expect(backSentence('DSP-273', true, null, null, true, null)).toBe(
        'Moved DSP-273 back to its place.',
      );
      expect(backSentence('DSP-273', true, 'DSP-228', null, true, 'DSP-214')).toBe(
        'Moved DSP-273 back below DSP-228.',
      );
      expect(backSentence('DSP-273', false, null, 'Sprint 15', true, null)).toBe(
        'Moved DSP-273 back to Sprint 15.',
      );
    });

    it('says the edges of what the filters show', () => {
      expect(edgeSentence('DSP-228', true, null, false, true)).toBe(
        'DSP-228 is the first issue your filters show. To the top in Move to puts it above every issue.',
      );
      expect(edgeSentence('DSP-228', false, null, true, true)).toBe(
        'DSP-228 is the last issue shown. Show more shows the issues after it.',
      );
      expect(edgeSentence('DSP-228', false, null, false, true)).toBe(
        'DSP-228 is the last issue your filters show. To the bottom in Move to puts it below every issue.',
      );
      expect(edgeSentence('DSP-228', true, G, false, true)).toBe(
        `DSP-228 is the first issue your filters show in ${G}. Move to sends it to another epic.`,
      );
      expect(edgeSentence('DSP-228', false, G, true, true)).toBe(
        `DSP-228 is the last row shown of ${G}. Show more shows the rows after it.`,
      );
      expect(edgeSentence('DSP-228', false, G, false, true)).toBe(
        `DSP-228 is the last issue your filters show in ${G}. Move to sends it to another epic.`,
      );
    });

    it('labels a group’s first-row item by the row it goes above', () => {
      expect(topLabel({ before: 'DSP-214' }, true)).toBe('Above DSP-214');
      expect(topLabel({ at: 'top' }, true)).toBe('To the top');
    });
  });
});
