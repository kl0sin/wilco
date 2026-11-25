import { TestBed } from '@angular/core/testing';
import { DESCRIPTION_EDITOR, DescriptionField, linkStyles } from './description-field';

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

  it('answers every ask for the editor’s styles only once the sheet has loaded, so a second ask (the composer warmed it, the field asks again) never mounts the editor unstyled', async () => {
    const said: string[] = [];
    void linkStyles().then(() => said.push('first'));
    void linkStyles().then(() => said.push('second'));
    await Promise.resolve();
    const links = document.querySelectorAll<HTMLLinkElement>('link[data-wl-editor]');
    expect([links.length, said]).toEqual([1, []]);
    links[0]?.dispatchEvent(new Event('load'));
    await new Promise((resolve) => setTimeout(resolve));
    expect(said).toEqual(['first', 'second']);
  });
});
