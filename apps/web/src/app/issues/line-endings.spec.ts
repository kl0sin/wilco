import { restoreEndings } from './line-endings';

describe('the line endings of a description', () => {
  it('keeps every surviving line its own ending when a line is deleted, in mixed and CR-only text (TYPED-1)', () => {
    const mixed = 'Intro by Anna K.\r\n\r\n- Dispatch one\r\n- Depot floor\n- Piotr three\r\n';
    const cr = '- Dispatch one\r- Depot floor\n- Piotr three\r';
    const last = '- Dispatch one\r\n- Depot floor\n- Piotr three\r\n';
    expect([
      restoreEndings(mixed, 'Intro by Anna K.\n\n- Dispatch one\n- Piotr three\n'),
      restoreEndings(cr, '- Dispatch one\n- Piotr three\n'),
      restoreEndings(last, '- Dispatch one\n- Depot floor\n'),
      restoreEndings('A\r\n\r\nB\nC\r\n', 'A\n\nC\n'),
    ]).toEqual([
      'Intro by Anna K.\r\n\r\n- Dispatch one\r\n- Piotr three\r\n',
      '- Dispatch one\r- Piotr three\r',
      '- Dispatch one\r\n- Depot floor\n',
      'A\r\n\r\nC\r\n',
    ]);
  });
});
