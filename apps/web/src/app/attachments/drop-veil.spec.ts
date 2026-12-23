import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AttachmentsStore } from './attachments.store';
import { DropVeil } from './drop-veil';

/** A drag event as a browser sends it, carrying `files` (jsdom has no DragEvent). */
function drag(type: string, target: EventTarget, files: File[] = [], kinds = ['Files']): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', {
    value: { types: kinds, files, dropEffect: 'none' },
  });
  target.dispatchEvent(event);
  return event;
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([]), AttachmentsStore] });
  const files = TestBed.inject(AttachmentsStore);
  const attach = vi.spyOn(files, 'attach').mockReturnValue([]);
  const fixture = TestBed.createComponent(DropVeil);
  fixture.componentRef.setInput('issueKey', 'DSP-221');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const words = () => [...el.querySelectorAll('.words p')].map((p) => p.textContent?.trim());
  return { el, fixture, attach, words };
}

@Component({ selector: 'app-description-field', template: `<p i18n>Steps</p>` })
class FieldStub {}

/** The New issue dialog as the veil sees it: its box, the description field in it, and its own veil. */
@Component({
  imports: [DropVeil, FieldStub],
  template: `<form class="dialog">
    <textarea class="title"></textarea><app-description-field /><button type="button" i18n>
      Size
    </button>
    <app-drop-veil [dialog]="true" (dropped)="got.push($event)" />
  </form>`,
})
class DialogHost {
  readonly got: File[][] = [];
}

describe('DropVeil', () => {
  afterEach(() => vi.restoreAllMocks());

  it('dims the sheet only for a dragged file, says where it lands and the limit, and counts enter and leave so it never flickers', async () => {
    const { el, fixture, words } = await render();
    drag('dragenter', document.body, [], ['text/plain']);
    await fixture.whenStable();
    expect(el.querySelector('.veil')).toBeNull();
    const child = document.body.appendChild(document.createElement('p'));
    drag('dragenter', document.body);
    drag('dragenter', child);
    drag('dragleave', document.body);
    await fixture.whenStable();
    expect(words()).toEqual(['Drop to attach to DSP-221', '25 MB at most']);
    drag('dragleave', child);
    await fixture.whenStable();
    expect(el.querySelector('.veil')).toBeNull();
    child.remove();
  });

  it('attaches a drop anywhere to the issue, and leaves one an editor took to the editor', async () => {
    const { attach, fixture, el } = await render();
    const photo = new File(['x'], 'bay-7-photo.jpg');
    drag('dragenter', document.body, [photo]);
    const taken = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(taken, 'dataTransfer', { value: { types: ['Files'], files: [photo] } });
    taken.preventDefault();
    document.body.dispatchEvent(taken);
    expect(attach).not.toHaveBeenCalled();
    drag('dragenter', document.body, [photo]);
    const dropped = drag('drop', document.body, [photo]);
    await fixture.whenStable();
    expect([dropped.defaultPrevented, attach.mock.calls, el.querySelector('.veil')]).toEqual([
      true,
      [[[photo], 'issue']],
      null,
    ]);
  });

  it('in the New issue dialog over an issue: raises the description, says so, and hands a drop or a paste off the text (in Title too) to it, never to the issue under it', async () => {
    const { attach } = await render();
    const fixture = TestBed.createComponent(DialogHost);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    // A dialog 800 px high, its description field from 100 to 400.
    Object.defineProperty(el.querySelector('form'), 'clientHeight', { value: 800 });
    el.querySelector('app-description-field')!.getBoundingClientRect = () =>
      new DOMRect(0, 100, 600, 300);
    const shot = new File(['x'], 'screenshot.png');
    const pill = el.querySelector('button')!;
    drag('dragenter', pill, [shot]);
    await fixture.whenStable();
    const field = el.querySelector('app-description-field')!;
    expect([
      [...el.querySelectorAll('.words p')].map((p) => p.textContent?.trim()),
      field.classList.contains('wl-droplit'),
    ]).toEqual([['Drop to add to the description'], true]);
    const dropped = drag('drop', pill, [shot]);
    const paste = (target: Element) => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: { files: [shot], getData: () => '' },
      });
      target.dispatchEvent(event);
    };
    paste(el.querySelector('textarea')!);
    paste(pill);
    await fixture.whenStable();
    expect([
      dropped.defaultPrevented,
      fixture.componentInstance.got,
      attach.mock.calls,
      field.classList.contains('wl-droplit'),
    ]).toEqual([true, [[shot], [shot], [shot]], [], false]);
    fixture.destroy();
    el.remove();
    // Closed, the issue's veil takes drops again.
    drag('dragenter', document.body, [shot]);
    drag('drop', document.body, [shot]);
    expect(attach.mock.calls).toEqual([[[shot], 'issue']]);
  });

  it('in the New issue dialog keeps a description too tall to leave the words room down, the words in the middle of the dialog', async () => {
    await render();
    const fixture = TestBed.createComponent(DialogHost);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
    Object.defineProperty(el.querySelector('form'), 'clientHeight', { value: 800 });
    const field = el.querySelector('app-description-field')!;
    field.getBoundingClientRect = () => new DOMRect(0, 100, 600, 640);
    drag('dragenter', el.querySelector('button')!, [new File(['x'], 'screenshot.png')]);
    await fixture.whenStable();
    expect([
      field.classList.contains('wl-droplit'),
      el.querySelector<HTMLElement>('.words')?.style.top,
    ]).toEqual([false, '']);
    fixture.destroy();
    el.remove();
  });

  it('attaches a file pasted outside every field to the issue, and leaves a field’s paste to it', async () => {
    const { attach } = await render();
    const shot = new File(['x'], 'screenshot.png');
    const paste = (target: Element) => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: { files: [shot], getData: () => '' },
      });
      target.dispatchEvent(event);
    };
    const field = document.body.appendChild(document.createElement('textarea'));
    paste(field);
    paste(document.body);
    expect(attach.mock.calls).toEqual([[[shot], 'issue']]);
    field.remove();
  });

  it('hands what a paste on the page started to the strip check, which says “Added” when its row is out of sight (review I1: one check for both)', async () => {
    const { attach } = await render();
    const files = TestBed.inject(AttachmentsStore);
    const said = vi.spyOn(files, 'sayUnseen').mockReturnValue();
    const started = [{ id: 'shot', name: 'screenshot.png' }] as ReturnType<typeof files.attach>;
    attach.mockReturnValue(started);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { files: [new File(['x'], 'screenshot.png')], getData: () => '' },
    });
    document.body.dispatchEvent(event);
    expect(said.mock.calls).toEqual([[started]]);
  });
});
