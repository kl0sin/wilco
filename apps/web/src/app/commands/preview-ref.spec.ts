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

  it('is never wider than 1160 and never above 16', () => {
    expect([
      modalBox({ left: 0, width: 1600 }, 0, 900),
      modalBox({ left: 0, width: 1000 }, null, 900),
    ]).toEqual([
      { left: 220, top: 16, width: 1160, height: 868 },
      { left: 24, top: 16, width: 952, height: 868 },
    ]);
  });

  it('keeps the lane heads readable on a short window while the box keeps its 400, and only below that falls back to 30 % of the window', () => {
    expect([
      // 1280 × 720 as measured: the heads end at 232 (their names at 202 to 222), the box's top 244, never 216 over them.
      modalBox({ left: 256, width: 1009 }, 232, 720),
      // 1000 × 900 as measured: the since-line wraps, the heads end at 272 (names to 262), the box's top 284, never 270.
      modalBox({ left: 256, width: 729 }, 272, 900),
      // Exactly 400 left under the heads.
      modalBox({ left: 0, width: 1000 }, 272, 700),
      // Under 400 left: the 30 % cap.
      modalBox({ left: 0, width: 1000 }, 500, 900),
      modalBox({ left: 0, width: 1000 }, 300, 600),
    ]).toEqual([
      { left: 280, top: 244, width: 961, height: 460 },
      { left: 280, top: 284, width: 681, height: 600 },
      { left: 24, top: 284, width: 952, height: 400 },
      { left: 24, top: 270, width: 952, height: 614 },
      { left: 24, top: 180, width: 952, height: 404 },
    ]);
  });
});
