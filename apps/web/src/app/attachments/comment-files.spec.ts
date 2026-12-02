import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AttachmentsStore } from './attachments.store';
import { CommentFiles } from './comment-files';
import { PAD_AFTER_FIX, PAD_SIZES, ROTATION, TOM_COMMENT } from './testing';

describe('CommentFiles', () => {
  it('lists the files a comment carries under its text, a video as its frame, and never repeats a picture its text shows', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const files = TestBed.inject(AttachmentsStore);
    const carried = { commentId: TOM_COMMENT };
    files.items.set([
      { ...PAD_AFTER_FIX, ...carried },
      { ...PAD_SIZES, ...carried },
      ROTATION,
      { ...PAD_SIZES, id: '019ad2c0-0000-7000-8000-0000000000b1', name: 'other.csv' },
    ]);
    const fixture = TestBed.createComponent(CommentFiles);
    fixture.componentRef.setInput('comment', TOM_COMMENT);
    fixture.componentRef.setInput(
      'body',
      `Fixed, see ![pad-after-fix.png](/api/v1/attachments/${PAD_AFTER_FIX.id})`,
    );
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      [...el.querySelectorAll('.line .name')].map((name) => name.textContent),
      el.querySelector('.frame')?.getAttribute('aria-label'),
    ]).toEqual([
      ['pad-sizes.csv', 'rotation-riverside.mp4'],
      'Play rotation-riverside.mp4, video, 4.8 MB',
    ]);
  });
});
