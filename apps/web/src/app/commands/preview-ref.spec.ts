import { modalBox } from './preview-ref';

// Issue preview plan, call 11: the modal's box is the rule, against the sheet and the lane heads as measured.
describe('modalBox (issue preview design, "The modal on the board")', () => {
  it('is 24 inside the sheet and centred in it, 12 under the lane heads, 16 above the window’s edge', () => {
    expect([
      modalBox({ left: 256, width: 1169 }, 194, 900),
      modalBox({ left: 256, width: 729 }, 230, 900),
    ]).toEqual([
      { left: 280, top: 206, width: 1121, height: 678 },
      { left: 280, top: 242, width: 681, height: 642 },
    ]);
  });

  it('is never wider than 1160, never above 16 and never lower than 30 % of the window', () => {
    expect([
      modalBox({ left: 0, width: 1600 }, 0, 900),
      modalBox({ left: 0, width: 1000 }, null, 900),
      modalBox({ left: 0, width: 1000 }, 500, 900),
    ]).toEqual([
      { left: 220, top: 16, width: 1160, height: 868 },
      { left: 24, top: 16, width: 952, height: 868 },
      { left: 24, top: 270, width: 952, height: 614 },
    ]);
  });
});
