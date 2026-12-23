import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AttachmentsStore } from './attachments.store';
import { ComposerFiles } from './composer-files';
import { PAD_SIZES, SIGNATURE } from './testing';

/** The comment form as the rows stand in it: its text above them. */
@Component({
  selector: 'app-comment-form',
  imports: [ComposerFiles],
  template: `<textarea aria-label="Comment" i18n-aria-label></textarea><app-composer-files />`,
})
class Form {}
@Component({ imports: [Form], template: `<app-comment-form />` })
class Host {}

describe('ComposerFiles', () => {
  afterEach(() => document.body.replaceChildren());

  it('takes a row out with “×” and puts focus on the next row’s “×”, after the last on the comment’s text', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
    const files = TestBed.inject(AttachmentsStore);
    files.items.set([SIGNATURE, PAD_SIZES]);
    files.composerIds.set([SIGNATURE.id, PAD_SIZES.id]);
    const fixture = TestBed.createComponent(Host);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    const remove = async () => {
      el.querySelector<HTMLButtonElement>('li button')!.click();
      await fixture.whenStable();
      return [
        document.activeElement?.getAttribute('aria-label'),
        [...el.querySelectorAll('li .name')].map((name) => name.textContent),
      ];
    };
    expect(el.querySelector('ul')?.getAttribute('aria-label')).toBe('Files');
    expect(await remove()).toEqual(['Remove pad-sizes.csv', ['pad-sizes.csv']]);
    expect(await remove()).toEqual(['Comment', []]);
    expect(files.composerIds()).toEqual([]);
  });
});
