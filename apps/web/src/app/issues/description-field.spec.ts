import { TestBed } from '@angular/core/testing';
import { DESCRIPTION_EDITOR, DescriptionField } from './description-field';

/** The editor's loader never answers: the plain text area stays, and no chunk is needed. */
async function render(look?: 'card' | 'dialog' | 'comment') {
  TestBed.configureTestingModule({
    providers: [{ provide: DESCRIPTION_EDITOR, useValue: () => new Promise(() => undefined) }],
  });
  const fixture = TestBed.createComponent(DescriptionField);
  if (look) fixture.componentRef.setInput('look', look);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).classList;
}

describe('DescriptionField', () => {
  it('takes the comment look as a host class, beside the dialog look', async () => {
    const comment = await render('comment');
    expect([comment.contains('look-comment'), comment.contains('look-dialog')]).toEqual([
      true,
      false,
    ]);
  });

  it.each([undefined, 'card', 'dialog'] as const)(
    'has no comment class with look %s',
    async (look) => {
      expect((await render(look)).contains('look-comment')).toBe(false);
    },
  );
});
