import { TestBed } from '@angular/core/testing';
import type { Attachment } from '@wilco/contracts';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA as SIGNED_IN } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { AttachmentsStore } from './attachments.store';
import {
  DSP_221_FILES,
  FakeXhr,
  MB,
  PAD_AFTER_FIX,
  PAD_OFF_CENTRE,
  PAD_SIZES,
  fileList,
  provideFakeXhr,
  stored,
} from './testing';

async function setUp(routes: Record<string, Reply | readonly Reply[]> = {}) {
  const server = fakeServer({
    'GET /issues/DSP-221/attachments': { status: 200, body: fileList() },
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(SIGNED_IN) } },
      AttachmentsStore,
      provideFakeXhr(),
    ],
  });
  await TestBed.inject(SessionStore).load();
  const files = TestBed.inject(AttachmentsStore);
  await files.load('DSP-221');
  return { files, server, toasts: TestBed.inject(ToastService) };
}

/** The store with no issue loaded, as the New issue dialog provides it. */
async function noIssue() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(SIGNED_IN) } },
      AttachmentsStore,
      provideFakeXhr(),
    ],
  });
  await TestBed.inject(SessionStore).load();
  return { files: TestBed.inject(AttachmentsStore), toasts: TestBed.inject(ToastService) };
}

const named = (name: string, bytes = 10) => new File([new Uint8Array(bytes)], name);
const toastParts = (toasts: ToastService) =>
  toasts
    .current()
    ?.parts?.map((part) => (part.bold ? `**${part.text}**` : part.text))
    .join('');

describe('AttachmentsStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the list; the strip leaves out the description’s own picture, pictures as tiles and other files as rows', async () => {
    const { files } = await setUp();
    expect([
      files.tiles().map((each) => each.name),
      files.rows().map((each) => each.name),
      files.walk().map((each) => each.name),
    ]).toEqual([
      [
        'pad-after-fix.png',
        'rotation-riverside.mp4',
        'tablet-8in-depot.jpg',
        'handover-sheet-riverside.pdf',
      ],
      ['signature-trace.zip', 'pad-sizes.csv'],
      [
        'pad-after-fix.png',
        'rotation-riverside.mp4',
        'tablet-8in-depot.jpg',
        'handover-sheet-riverside.pdf',
        'pad-off-centre.png',
      ],
    ]);
  });

  it('keeps the uploader’s held files out of the strip, the rows and the viewer’s walk, though a draft still draws them', async () => {
    const { files } = await setUp();
    const heldPicture = {
      ...PAD_AFTER_FIX,
      id: '019ad2c0-0000-7000-8000-0000000000a1',
      held: true,
    };
    const heldFile = { ...PAD_SIZES, id: '019ad2c0-0000-7000-8000-0000000000a2', held: true };
    files.items.set([heldPicture, heldFile, ...DSP_221_FILES]);
    const ids = (list: readonly { id: string }[]) => list.map((each) => each.id);
    expect([
      ids([...files.tiles(), ...files.rows(), ...files.walk()]).filter((id) =>
        [heldPicture.id, heldFile.id].includes(id),
      ),
      files.live().has(heldPicture.id),
    ]).toEqual([[], true]);
  });

  it('gives a picture’s size where the server sent it', async () => {
    const { files } = await setUp();
    files.items.set([{ ...PAD_AFTER_FIX, width: 1280, height: 853 }, PAD_SIZES]);
    expect([...files.sizes()]).toEqual([[PAD_AFTER_FIX.id, [1280, 853]]]);
  });

  it('draws nothing and says nothing when the list cannot be read', async () => {
    const { files, toasts } = await setUp({ 'GET /issues/DSP-221/attachments': { status: 404 } });
    expect([files.items().length, toasts.current()]).toEqual([0, null]);
  });

  it('refuses before anything is sent: one toast, each reason after its names in bold', async () => {
    const { files, toasts } = await setUp();
    const started = files.attach(
      [named('a.exe'), named('b.exe'), named('walkthrough.mp4', 26 * MB)],
      'issue',
    );
    expect([started.length, FakeXhr.made.length, toastParts(toasts)]).toEqual([
      0,
      0,
      '**a.exe**, **b.exe** This kind is not allowed. **walkthrough.mp4** Too large: 25 MB at most.',
    ]);
  });

  it('says an editor’s refusal in that editor’s foot instead of a toast', async () => {
    const { files, toasts } = await setUp();
    files.attach([named('run.bat')], 'comment');
    expect([files.footLine(), toasts.current()]).toEqual([
      { target: 'comment', text: 'run.bat: This kind is not allowed.' },
      null,
    ]);
  });

  it('sends the raw file under a v7 id it chose, with its own type, held from an editor; progress, then the stored file in its place', async () => {
    const { files } = await setUp();
    const [upload] = files.attach([named('bay-7-photo.jpg')], 'description');
    const xhr = FakeXhr.made[0]!;
    expect([
      xhr.method,
      xhr.url.split('?')[0],
      xhr.headers,
      xhr.query()['name'],
      xhr.query()['held'],
      /^[0-9a-f]{8}-[0-9a-f]{4}-7/.test(xhr.query()['id'] ?? ''),
      xhr.query()['id'] === upload?.id,
      files.live().has(upload!.id),
    ]).toEqual([
      'POST',
      '/api/v1/issues/DSP-221/attachments',
      { 'Content-Type': 'application/octet-stream' },
      'bay-7-photo.jpg',
      'true',
      true,
      true,
      true,
    ]);
    xhr.progress(0.5);
    expect(upload!.progress()).toBe(0.5);
    xhr.answer(201, stored(xhr));
    expect(await upload!.done).toMatchObject({ id: upload!.id, held: true });
    expect([files.uploads().length, files.items()[0]?.id]).toEqual([0, upload!.id]);
  });

  it('a file of the issue is not held; Stop aborts it, it leaves and the toast says so', async () => {
    const { files, toasts } = await setUp();
    const [upload] = files.attach([named('bay-6-tablet.jpg')], 'issue');
    const xhr = FakeXhr.made[0]!;
    expect(xhr.query()['held']).toBeUndefined();
    files.stop(upload!.id);
    expect([xhr.aborted, await upload!.done, files.uploads().length, toastParts(toasts)]).toEqual([
      true,
      null,
      0,
      'Stopped **bay-6-tablet.jpg**',
    ]);
  });

  it('the server’s 413 and 415 give the same words', async () => {
    const { files, toasts } = await setUp();
    files.attach([named('scan.pdf')], 'issue');
    FakeXhr.made[0]!.answer(415, { statusCode: 415, code: 'kind_not_allowed', message: 'x' });
    expect(toastParts(toasts)).toBe('**scan.pdf** This kind is not allowed.');
  });

  it('keeps a file unsent while there is no issue (the New issue dialog), any file but a picture as a row, then sends those the text links and the rows to the new issue, the rows not held, and ends the rest', async () => {
    const { files, toasts } = await noIssue();
    expect(files.attach([named('bay-7-photo.jpg')], 'description')).toEqual([]);
    files.keepUnsent = true;
    const [shot, sheet, gone] = files.attach(
      [named('bay-7-photo.jpg'), named('handover.pdf'), named('pad-sizes.csv')],
      'description',
    );
    // The real limit is the server's, read only with an issue: a large file is kept and the server says.
    const large = named('rotation-riverside.mp4');
    Object.defineProperty(large, 'size', { value: 30 * MB });
    const [video] = files.attach([large], 'description');
    files.attach([named('run.bat')], 'description');
    const opened = () => FakeXhr.made.filter((xhr) => xhr.url);
    expect([
      opened().length,
      shot!.kept(),
      files.live().has(shot!.id),
      files.footLine()?.text,
      files.composerIds(),
    ]).toEqual([
      0,
      true,
      true,
      'run.bat: This kind is not allowed.',
      [sheet!.id, gone!.id, video!.id],
    ]);
    const sent = files.sendKept('DSP-230', [shot!.id, sheet!.id, video!.id]);
    expect([
      opened().map((xhr) => [xhr.url.split('?')[0], xhr.query()['id'], xhr.query()['held']]),
      shot!.kept(),
      await gone!.done,
    ]).toEqual([
      [
        ['/api/v1/issues/DSP-230/attachments', shot!.id, 'true'],
        ['/api/v1/issues/DSP-230/attachments', sheet!.id, undefined],
        ['/api/v1/issues/DSP-230/attachments', video!.id, undefined],
      ],
      false,
      null,
    ]);
    expect(files.composerIds()).toEqual([sheet!.id, video!.id]);
    opened()[0]!.answer(201, stored(opened()[0]!, { held: false, inDescription: true }));
    // The text that took it is gone by now: a refusal is a toast.
    opened()[1]!.answer(201, stored(opened()[1]!));
    // The server's own limit, as it said it.
    opened()[2]!.answer(413, {
      statusCode: 413,
      code: 'too_large',
      message: 'Too large: 1 MB at most.',
    });
    expect([
      files.uploads().length,
      toastParts(toasts),
      sent.map((each) => [each.name, each.said()]),
    ]).toEqual([
      0,
      '**rotation-riverside.mp4** Too large: 1 MB at most.',
      // The words its toast said, for the dialog's own toast, which replaces it.
      [
        ['rotation-riverside.mp4', 'Too large: 1 MB at most.'],
        ['handover.pdf', null],
        ['bay-7-photo.jpg', null],
      ],
    ]);
    // The next draft's files are kept too, never sent to the issue just made (Create another).
    files.attach([named('pad-sizes.csv')], 'description');
    expect([opened().length, files.uploads()[0]?.kept()]).toEqual([3, true]);
  });

  it('ends every kept file unsent when the dialog closes', async () => {
    const { files } = await noIssue();
    files.keepUnsent = true;
    const [shot] = files.attach([named('bay-7-photo.jpg')], 'description');
    files.dropKept();
    expect([
      await shot!.done,
      files.uploads().length,
      FakeXhr.made.filter((xhr) => xhr.url).length,
    ]).toEqual([null, 0, 0]);
  });

  it('a comment’s file that is not a picture is a row of the comment; a picture is not', async () => {
    const { files } = await setUp();
    const [csv, photo] = files.attach([named('sizes.csv'), named('mill-lane.jpg')], 'comment');
    expect(files.composerIds()).toEqual([csv!.id]);
    expect(photo).toBeDefined();
  });

  it('Delete takes the file out at once and offers Undo; Undo puts it back in its place', async () => {
    const removal = '019ad2c0-0000-7000-8000-0000000000f1';
    const { files, toasts, server } = await setUp({
      [`DELETE /attachments/${PAD_SIZES.id}`]: {
        status: 200,
        body: { id: PAD_SIZES.id, removal, until: '2026-12-02T12:00:00.000Z' },
      },
      [`POST /attachments/${PAD_SIZES.id}/restore`]: { status: 200, body: PAD_SIZES },
    });
    const deleting = files.remove(PAD_SIZES.id);
    expect(files.rows().map((each) => each.name)).toEqual(['signature-trace.zip']);
    await deleting;
    expect(toastParts(toasts)).toBe('Deleted **pad-sizes.csv**');
    toasts.current()?.action?.run();
    await vi.waitFor(() =>
      expect(files.items().map((each) => each.id)).toEqual(DSP_221_FILES.map((each) => each.id)),
    );
    expect(server.calls.at(-1)).toEqual({
      method: 'POST',
      path: `/attachments/${PAD_SIZES.id}/restore`,
      body: { removal },
    });
  });

  it('a read that left before a Delete ended does not bring the file back: it reads again (round 7)', async () => {
    const without = fileList(DSP_221_FILES.filter((each) => each.id !== PAD_SIZES.id));
    const { files, server } = await setUp({
      'GET /issues/DSP-221/attachments': [
        { status: 200, body: fileList() },
        { status: 200, body: fileList() },
        { status: 200, body: without },
      ],
      [`DELETE /attachments/${PAD_SIZES.id}`]: {
        status: 200,
        body: {
          id: PAD_SIZES.id,
          removal: '019ad2c0-0000-7000-8000-0000000000f1',
          until: '2026-12-02T12:00:00.000Z',
        },
      },
    });
    const drawn: string[][] = [];
    const reading = files.load('DSP-221');
    const deleting = files.remove(PAD_SIZES.id);
    drawn.push(files.rows().map((each) => each.name));
    await Promise.all([reading, deleting]);
    drawn.push(files.rows().map((each) => each.name));
    expect(drawn).toEqual([['signature-trace.zip'], ['signature-trace.zip']]);
    expect(server.calls.filter((call) => call.method === 'GET').length).toBeGreaterThanOrEqual(2);
  });

  it('a read that already holds a file still on its way here draws it once, as the upload (round 7)', async () => {
    const { files } = await setUp();
    files.attach([named('pad-before-fix.zip')], 'issue');
    const { id } = files.uploads()[0]!;
    vi.mocked(globalThis.fetch).mockImplementation(
      fakeServer({
        'GET /issues/DSP-221/attachments': {
          status: 200,
          body: fileList([{ ...PAD_SIZES, id, name: 'pad-before-fix.zip' }, ...DSP_221_FILES]),
        },
      }).fetch,
    );
    await files.load('DSP-221');
    expect([
      files.uploads().map((each) => each.id),
      files.rows().filter((each) => each.id === id),
      files.items().some((each) => each.id === id),
    ]).toEqual([[id], [], true]);
    FakeXhr.made.at(-1)!.answer(201, { ...PAD_SIZES, id, name: 'pad-before-fix.zip' });
    await vi.waitFor(() => expect(files.uploads()).toHaveLength(0));
    expect(files.rows().filter((each) => each.id === id)).toHaveLength(1);
  });

  /** Each later read of the list waits for its own answer, given in any order; the rest is answered by the fake server. */
  function heldReads() {
    const answer = vi.mocked(globalThis.fetch).getMockImplementation()!;
    const reads: ((status: number, items?: readonly Attachment[]) => void)[] = [];
    vi.mocked(globalThis.fetch).mockImplementation((input, init) =>
      String(input).endsWith('/issues/DSP-221/attachments')
        ? new Promise((resolve) =>
            reads.push((status, items = DSP_221_FILES) =>
              resolve(
                new Response(JSON.stringify(fileList(items)), {
                  status,
                  headers: { 'content-type': 'application/json' },
                }),
              ),
            ),
          )
        : answer(input, init),
    );
    return reads;
  }

  it('an answer that left before an upload ended is read again, so the new file stays', async () => {
    const { files } = await setUp();
    const reads = heldReads();
    const loading = files.load('DSP-221');
    const [upload] = files.attach([named('bay-6-tablet.jpg')], 'issue');
    const file = stored(FakeXhr.made.at(-1)!, { held: false });
    FakeXhr.made.at(-1)!.answer(201, file);
    await upload!.done;
    reads[0]!(200);
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    expect(files.items().some((each) => each.id === file.id)).toBe(true);
    reads[1]!(200, [file, ...DSP_221_FILES]);
    await loading;
    expect(files.items().map((each) => each.id)).toEqual(
      [file, ...DSP_221_FILES].map((each) => each.id),
    );
  });

  it('an answer that left before an Undo ended is read again, so the file stays back', async () => {
    const { files } = await setUp({
      [`POST /attachments/${PAD_SIZES.id}/restore`]: { status: 200, body: PAD_SIZES },
    });
    const without = DSP_221_FILES.filter((each) => each.id !== PAD_SIZES.id);
    files.items.set(without);
    const reads = heldReads();
    const loading = files.load('DSP-221');
    await files.restore(PAD_SIZES, '019ad2c0-0000-7000-8000-0000000000f1');
    reads[0]!(200, without);
    await vi.waitFor(() => expect(reads).toHaveLength(2));
    expect(files.items().some((each) => each.id === PAD_SIZES.id)).toBe(true);
    reads[1]!(200);
    await loading;
    expect(files.items()).toHaveLength(DSP_221_FILES.length);
  });

  it('keeps the older answer when the newer read fails, and drops it when the newer one was drawn', async () => {
    const { files } = await setUp();
    const reads = heldReads();
    const two = [files.load('DSP-221'), files.load('DSP-221')];
    reads[1]!(500);
    await two[1];
    reads[0]!(200, [PAD_SIZES]);
    await two[0];
    expect(files.items().map((each) => each.id)).toEqual([PAD_SIZES.id]);
    const more = [files.load('DSP-221'), files.load('DSP-221')];
    reads[3]!(200);
    await more[1];
    reads[2]!(200, []);
    await more[0];
    expect(files.items()).toHaveLength(DSP_221_FILES.length);
  });

  it('a refused delete puts the file back and says why', async () => {
    const { files, toasts } = await setUp({
      [`DELETE /attachments/${PAD_AFTER_FIX.id}`]: {
        status: 404,
        body: { statusCode: 404, code: 'attachment_not_found', message: 'The file is not there.' },
      },
    });
    await files.remove(PAD_AFTER_FIX.id);
    expect([files.items()[0]?.id, toasts.message()]).toEqual([
      PAD_AFTER_FIX.id,
      'The file is not there.',
    ]);
  });

  it('a link is live only while its file is in the list or on its way', async () => {
    const { files } = await setUp({
      [`DELETE /attachments/${PAD_OFF_CENTRE.id}`]: {
        status: 200,
        body: {
          id: PAD_OFF_CENTRE.id,
          removal: PAD_OFF_CENTRE.id,
          until: '2026-12-02T12:00:00.000Z',
        },
      },
    });
    expect(files.live().has(PAD_OFF_CENTRE.id)).toBe(true);
    await files.remove(PAD_OFF_CENTRE.id);
    expect(files.live().has(PAD_OFF_CENTRE.id)).toBe(false);
  });
});
