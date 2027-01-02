import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Attachment } from '@wilco/contracts';
import { AttachmentsStore, type Upload } from './attachments.store';
import { FileStrip } from './file-strip';
import { DSP_221_FILES, PAD_SIZES, ROTATION, SIGNATURE, TOM, TOM_COMMENT } from './testing';

async function render(uploads: Upload[] = []) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      AttachmentsStore,
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
    ],
  });
  const files = TestBed.inject(AttachmentsStore);
  files.items.set(DSP_221_FILES);
  files.uploads.set(uploads);
  files.commenters.set(new Map([[TOM_COMMENT, TOM.name]]));
  const fixture = TestBed.createComponent(FileStrip);
  await fixture.whenStable();
  return { el: fixture.nativeElement as HTMLElement, files, fixture };
}

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();

describe('FileStrip', () => {
  it('draws the pictures as tiles named for what they open and the other files as rows, with no count anywhere', async () => {
    const { el } = await render();
    expect(el.querySelector('ul.tiles')?.getAttribute('aria-label')).toBe('Pictures and documents');
    expect(
      [...el.querySelectorAll('.tile')].map((tile) => tile.getAttribute('aria-label')),
    ).toEqual([
      'Open pad-after-fix.png, image, 640 KB',
      'Open rotation-riverside.mp4, video, 4.8 MB',
      'Open tablet-8in-depot.jpg, image, 2.3 MB',
      'Open handover-sheet-riverside.pdf, PDF, 310 KB',
    ]);
    expect(
      [...el.querySelectorAll('.row a.name')].map((name) => name.getAttribute('aria-label')),
    ).toEqual([
      'Download signature-trace.zip, file, 819 KB, Jan S.',
      'Download pad-sizes.csv, file, 4 KB, Piotr',
    ]);
    expect(el.querySelectorAll('.tile .play').length).toBe(1);
    expect(text(el)).not.toMatch(/\+\d|\d+ files|\bof \d/);
  });

  it('on a request, draws the customer’s files in a group of their own under the team’s, headed by who sent them', async () => {
    const { el, files, fixture } = await render();
    const lena = { id: '019ad2c0-0000-7000-8000-00000000a011', name: 'Lena P.', image: null };
    const scan: Attachment = {
      ...PAD_SIZES,
      id: '019ad2c0-0000-7000-8000-000000000051',
      name: 'gate-3-scan.png',
      kind: 'png',
      look: 'image',
      thumb: true,
      uploader: lena,
      fromCustomer: true,
    };
    const log: Attachment = {
      ...PAD_SIZES,
      id: '019ad2c0-0000-7000-8000-000000000052',
      name: 'scanner.log',
      kind: 'text',
      uploader: lena,
      fromCustomer: true,
    };
    files.items.set([PAD_SIZES, scan, log]);
    fixture.componentRef.setInput('customer', 'Northwind Logistics');
    await fixture.whenStable();
    const groups = [...el.querySelectorAll('.group')];
    expect(
      groups.map((group) => [
        text(group.querySelector('.from')),
        [...group.querySelectorAll('.tile, .row a.name')].map(
          (each) => each.getAttribute('title') ?? text(each),
        ),
      ]),
    ).toEqual([
      [undefined, ['pad-sizes.csv']],
      [
        'From the customer: Lena P., Northwind Logistics',
        ['Open gate-3-scan.png, image, 4 KB', 'scanner.log'],
      ],
    ]);
    // The viewer walks the team’s, then the customer’s.
    expect(files.walk().map((each) => each.name)).toEqual(['gate-3-scan.png']);
    // A team issue has one group, with no heading.
    files.items.set([PAD_SIZES]);
    fixture.componentRef.setInput('customer', null);
    await fixture.whenStable();
    expect([el.querySelectorAll('.group').length, el.querySelector('.from')]).toEqual([1, null]);
  });

  it('says where a comment’s file is used, after its size', async () => {
    const { el, files, fixture } = await render();
    files.items.set([{ ...PAD_SIZES, commentId: TOM_COMMENT }]);
    fixture.detectChanges();
    expect(text(el.querySelector('.row .size'))).toBe("4 KB · in Tom R.'s comment");
  });

  it('draws an upload at its final size with its bar, "Uploading" in the size’s place and "×" to stop it', async () => {
    const progress = signal(0.45);
    const upload: Upload = {
      id: '019ad2c0-0000-7000-8000-000000000031',
      name: 'pad-log.txt',
      look: 'file',
      size: 4000,
      target: 'issue',
      preview: null,
      progress,
      kept: signal(false),
      said: signal<string | null>(null),
      done: new Promise(() => undefined),
    };
    const { el, fixture } = await render([upload]);
    const row = el.querySelector('.row.up');
    expect([
      text(row?.querySelector('.size')),
      row?.querySelector('time'),
      row?.querySelector('button')?.getAttribute('aria-label'),
      (row?.querySelector('.bar') as HTMLElement | null)?.style.getPropertyValue('--p'),
    ]).toEqual(['Uploading', null, 'Stop uploading pad-log.txt', '0.45']);
    progress.set(1);
    fixture.detectChanges();
    expect((row?.querySelector('.bar') as HTMLElement | null)?.style.getPropertyValue('--p')).toBe(
      '1',
    );
  });

  it('offers Delete in a file’s menu only to who may delete it', async () => {
    const { el, files, fixture } = await render();
    files.items.set([SIGNATURE, { ...PAD_SIZES, mayDelete: true }]);
    await fixture.whenStable();
    const menu = async (at: number) => {
      const trigger = el.querySelectorAll<HTMLButtonElement>('.row .more')[at]!;
      trigger.click();
      await fixture.whenStable();
      const items = [...document.querySelectorAll('[role="menuitem"]')].map(text);
      trigger.click();
      await fixture.whenStable();
      return items;
    };
    expect([await menu(0), await menu(1)]).toEqual([
      ['Download', 'Copy link'],
      ['Download', 'Copy link', 'Delete'],
    ]);
  });

  describe('keeps focus off the body when an upload’s row changes under it', () => {
    const upload = (): { upload: Upload; land: (stored: Attachment | null) => void } => {
      let land!: (stored: Attachment | null) => void;
      const done = new Promise<Attachment | null>((resolve) => (land = resolve));
      const id = '019ad2c0-0000-7000-8000-000000000032';
      const at = { id, name: 'pad-log.txt', look: 'file', size: 4000, target: 'issue' } as const;
      return {
        upload: {
          ...at,
          preview: null,
          progress: signal(0.4),
          kept: signal(false),
          said: signal<string | null>(null),
          done,
        },
        land,
      };
    };
    afterEach(() => document.body.replaceChildren());

    it('when it lands: to that row’s “⋯”', async () => {
      const { upload: up, land } = upload();
      const { el, files, fixture } = await render([up]);
      document.body.append(el);
      el.querySelector<HTMLButtonElement>('.row.up button')!.focus();
      const file: Attachment = { ...PAD_SIZES, id: up.id, name: up.name };
      files.items.update((items) => [file, ...items]);
      files.uploads.set([]);
      land(file);
      await fixture.whenStable();
      expect(document.activeElement?.getAttribute('aria-label')).toBe('More for pad-log.txt');
    });

    it('when “×” stops it: to the next row’s “⋯”', async () => {
      const { upload: up, land } = upload();
      const { el, files, fixture } = await render([up]);
      document.body.append(el);
      el.querySelector<HTMLButtonElement>('.row.up button')!.click();
      el.querySelector<HTMLButtonElement>('.row.up button')!.focus();
      files.uploads.set([]);
      land(null);
      await fixture.whenStable();
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        'More for signature-trace.zip',
      );
    });
  });

  it('when another person deletes the file that has focus, moves it to the next row, else the previous, else “Attach a file”', async () => {
    const { el, files, fixture } = await render();
    const card = document.body.appendChild(document.createElement('app-description-card'));
    card.innerHTML = '<button class="attach"></button>';
    card.append(el);
    const gone = async (id: string) => {
      files.items.update((items) =>
        items.filter((each) => each.id !== id).map((each) => ({ ...each })),
      );
      await fixture.whenStable();
      const at = document.activeElement;
      return at?.closest('[data-file]')?.getAttribute('data-file') ?? at?.className;
    };
    try {
      files.items.set([ROTATION, SIGNATURE, PAD_SIZES]);
      await fixture.whenStable();
      el.querySelector<HTMLElement>(`[data-file="${SIGNATURE.id}"] a.name`)!.focus();
      expect([await gone(SIGNATURE.id), await gone(PAD_SIZES.id)]).toEqual([
        PAD_SIZES.id,
        'attach',
      ]);
      files.items.set([ROTATION, SIGNATURE, PAD_SIZES]);
      await fixture.whenStable();
      el.querySelector<HTMLElement>(`[data-file="${PAD_SIZES.id}"] a.name`)!.focus();
      expect(await gone(PAD_SIZES.id)).toBe(SIGNATURE.id);
      // Focus elsewhere stays where it is.
      card.querySelector<HTMLElement>('.attach')!.focus();
      expect(await gone(SIGNATURE.id)).toBe('attach');
    } finally {
      card.remove();
    }
  });

  it('opens the viewer from a tile, with the tile as its opener', async () => {
    const { el, files } = await render();
    const tile = el.querySelectorAll<HTMLButtonElement>('button.tile')[1]!;
    tile.click();
    expect(files.viewing()).toEqual({ id: ROTATION.id, opener: tile });
  });
});
