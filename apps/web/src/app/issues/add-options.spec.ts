import { ADD_BOARD_OPTIONS, ADD_ORGANISATION_OPTIONS, boardOptionsLine } from './add-options';

describe('boardOptionsLine', () => {
  it('sends a board’s own field to Columns, and a shared one to the organisation’s fields for Owners and Admins only', () => {
    expect([
      boardOptionsLine({ shared: false }, false),
      boardOptionsLine({}, true),
      boardOptionsLine({ shared: true }, true),
      boardOptionsLine({ shared: true }, false),
    ]).toEqual([ADD_BOARD_OPTIONS, ADD_BOARD_OPTIONS, ADD_ORGANISATION_OPTIONS, undefined]);
  });
});
