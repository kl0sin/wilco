import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeClock } from '../ui/atoms/testing';
import { AttachmentsStore } from './attachments.store';
import { FileViewer, VIEWER_FILES } from './file-viewer';
import { DSP_221_FILES, PAD_AFTER_FIX, PAD_OFF_CENTRE, ROTATION } from './testing';

// jsdom has no modal dialogs: showModal and close set `open` as a browser does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

async function render() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      AttachmentsStore,
      { provide: VIEWER_FILES, useExisting: AttachmentsStore },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
    ],
  });
  const files = TestBed.inject(AttachmentsStore);
  files.items.set(DSP_221_FILES);
  const fixture = TestBed.createComponent(FileViewer);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const opener = document.body.appendChild(document.createElement('button'));
  return { el, files, fixture, opener, dialog: el.querySelector('dialog')! };
}

describe('FileViewer', () => {
  afterEach(() => document.body.querySelectorAll('body > button').forEach((each) => each.remove()));

  it('opens on the file with its bar, and its arrows name their neighbours, the ends only "Previous" and "Next"', async () => {
    const { files, fixture, dialog, opener } = await render();
    files.viewing.set({ id: PAD_AFTER_FIX.id, opener });
    await fixture.whenStable();
    const label = (which: string) =>
      dialog.querySelector(`.nav.${which}`)?.getAttribute('aria-label');
    expect([
      dialog.open,
      dialog.querySelector('.name')?.textContent,
      dialog.querySelector('.meta')?.textContent?.replace(/\s+/g, ' ').trim(),
      dialog.querySelector('img.one')?.getAttribute('src'),
      label('prev'),
      label('next'),
      (dialog.querySelector('.nav.prev') as HTMLButtonElement).disabled,
    ]).toEqual([
      true,
      'pad-after-fix.png',
      '640 KB · Anna K. · 09:36',
      `/api/v1/attachments/${PAD_AFTER_FIX.id}`,
      'Previous',
      'Next: rotation-riverside.mp4',
      true,
    ]);
    expect(dialog.textContent).not.toMatch(/\d+ of \d+/);
  });

  it('draws a PDF once: the same files read again leave its pages alone, and closing and opening it again draws it anew', async () => {
    const { files, fixture, opener, dialog } = await render();
    const pdf = DSP_221_FILES.find((each) => each.look === 'pdf')!;
    const fetched = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(null, { status: 500 })));
    try {
      const draws = () => fetched.mock.calls.length;
      files.viewing.set({ id: pdf.id, opener });
      await fixture.whenStable();
      await vi.waitFor(() => expect(draws()).toBe(1));
      files.items.set(DSP_221_FILES.map((each) => ({ ...each })));
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(draws()).toBe(1);
      files.viewing.set(null);
      await fixture.whenStable();
      await vi.waitFor(() => expect(dialog.open).toBe(false));
      files.viewing.set({ id: pdf.id, opener });
      await fixture.whenStable();
      await vi.waitFor(() => expect(draws()).toBe(2));
    } finally {
      fetched.mockRestore();
    }
  });

  it('walks with → and ← in the strip’s order, the description’s picture last, and plays a video in place', async () => {
    const { files, fixture, dialog, opener } = await render();
    files.viewing.set({ id: PAD_AFTER_FIX.id, opener });
    await fixture.whenStable();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await fixture.whenStable();
    expect([files.viewing()?.id, dialog.querySelector('video.one')?.getAttribute('src')]).toEqual([
      ROTATION.id,
      `/api/v1/attachments/${ROTATION.id}`,
    ]);
    // Inside the playing video the arrows seek it; the viewer stays.
    dialog
      .querySelector('video.one')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await fixture.whenStable();
    expect(files.viewing()?.id).toBe(ROTATION.id);
    files.viewing.set({ id: PAD_OFF_CENTRE.id, opener });
    await fixture.whenStable();
    expect(dialog.querySelector('.nav.next')?.getAttribute('aria-label')).toBe('Next');
  });

  it('keeps the page’s letter keys from acting behind it', async () => {
    const { files, fixture, dialog, opener } = await render();
    files.viewing.set({ id: PAD_AFTER_FIX.id, opener });
    await fixture.whenStable();
    const heard = vi.fn();
    document.addEventListener('keydown', heard);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }));
    document.removeEventListener('keydown', heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it('closes on Escape after its fade, and gives focus back to what opened it', async () => {
    const { files, fixture, dialog, opener } = await render();
    files.viewing.set({ id: PAD_AFTER_FIX.id, opener });
    await fixture.whenStable();
    const tick = fakeClock(fixture);
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    await tick(0);
    expect([cancel.defaultPrevented, dialog.open, dialog.classList.contains('out')]).toEqual([
      true,
      true,
      true,
    ]);
    await tick(120);
    expect([dialog.open, document.activeElement]).toEqual([false, opener]);
  });
});
