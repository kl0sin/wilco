import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IssueStore } from './issue.store';
import { MarkdownView } from './markdown-view';
import { PEOPLE, issuePeople } from './testing';

// Angular's sanitizer warns on the console in development mode whenever it removes something. Those warnings are expected here: the spy keeps them out of the output, and the tests assert that only the two known ones appear.
const KNOWN_WARNINGS = ['sanitizing unsafe URL value', 'sanitizing HTML stripped some content'];
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  expect(
    warn.mock.calls.filter(
      ([message]: unknown[]) => !KNOWN_WARNINGS.some((known) => String(message).includes(known)),
    ),
  ).toEqual([]);
  vi.restoreAllMocks();
});

async function render(source: string): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(MarkdownView);
  fixture.componentRef.setInput('source', source);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

function attributesOf(el: HTMLElement) {
  return [...el.querySelectorAll('*')].flatMap((node) =>
    [...node.attributes].map((attribute) => [attribute.name, attribute.value] as const),
  );
}

/** The scheme a browser would use for the address, after it drops tabs, newlines and spaces as it does. */
const schemeOf = (address: string) => new URL(address, 'https://example.com/').protocol;

it('never lets script, handlers or script addresses into the page', async () => {
  const el = await render(
    [
      '[click](javascript:alert(1))',
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '![x](javascript:alert(2))',
      '<a href="javascript:alert(3)">a</a>',
    ].join('\n\n'),
  );
  const attributes = attributesOf(el);
  expect(el.querySelector('script')).toBeNull();
  expect(attributes.filter(([name]) => name.startsWith('on'))).toEqual([]);
  expect(
    attributes.filter(
      ([name, value]) => (name === 'href' || name === 'src') && /^\s*javascript:/i.test(value),
    ),
  ).toEqual([]);
  expect(el.textContent).toContain('<script>alert(1)</script>'); // shown as text
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('sanitizing unsafe URL value javascript:alert(1)'),
  );
});
it('links https images only, and keeps the state of a task list readable', async () => {
  const el = await render(
    '![map](https://example.com/map.png)\n\n![bad](javascript:alert(2))\n\n- [x] call the crew\n- [ ] check the tablet',
  );
  // A picture from another host is a link to it (the install's WILCO_REMOTE_IMAGES is off).
  expect([
    el.querySelector('img'),
    [...el.querySelectorAll('a')].map((link) => [link.getAttribute('href'), link.textContent]),
  ]).toEqual([null, [['https://example.com/map.png', 'map']]]);
  // The state of a task item reaches the page as its box's name (the sanitizer drops inputs, wave C Task 8).
  expect(
    [...el.querySelectorAll('li')].map((item) => [
      item.className,
      item.querySelector('[role="img"]')?.getAttribute('aria-label'),
      item.querySelector('[role="img"]')?.className,
      item.textContent?.trim(),
    ]),
  ).toEqual([
    [
      'task done',
      'Done',
      'wl-checkbox wl-checkbox--disabled wl-checkbox--checked',
      'call the crew',
    ],
    ['task', 'Not done', 'wl-checkbox wl-checkbox--disabled', 'check the tablet'],
  ]);
  expect(el.querySelector('input')).toBeNull();
});
it('keeps a code block focusable and its headings under the card heading, past the sanitizer', async () => {
  const el = await render('# Steps\n\n```\n' + 'x'.repeat(400) + '\n```');
  expect([
    el.querySelector('h1'),
    el.querySelector('h3')?.textContent,
    el.querySelector('pre')?.getAttribute('tabindex'),
  ]).toEqual([null, 'Steps', '0']);
});
it('keeps the box a table scrolls in focusable, past the sanitizer', async () => {
  const el = await render('| a | b |\n|---|---|\n| 1 | 2 |');
  const box = el.querySelector('.prose > div.table');
  expect([box?.getAttribute('tabindex'), box?.querySelectorAll('td').length]).toEqual(['0', 2]);
});
it('keeps nested lists, code, tables and long lines, with no inline style or handler', async () => {
  const el = await render(
    '- one\n  - two\n\n```ts\nconst a = 1 < 2;\n```\n\n| a | b |\n|:-|-:|\n| 1 | 2 |\n\n' +
      'x'.repeat(5000),
  );
  expect([
    el.querySelectorAll('ul ul li').length,
    el.querySelector('pre code')?.textContent,
    el.querySelectorAll('td').length,
  ]).toEqual([1, 'const a = 1 < 2;\n', 2]);
  expect(el.querySelector('[style], script, iframe, style')).toBeNull();
  expect(el.textContent).toContain('x'.repeat(5000));
});
it('keeps disguised script and data addresses, entities and smuggled handlers harmless', async () => {
  const el = await render(
    [
      '[upper](JaVaScRiPt:alert(1))',
      '[entity](javascript&colon;alert(1))',
      '[hex](&#x6A;avascript&#x3A;alert(1))',
      '[angle](<javascript:alert(1)>)',
      '[spaced](<java\tscript:alert(1)>)',
      '[nested](javascript:javascript:alert(1))',
      '[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
      '[vb](vbscript:msgbox(1))',
      '![svg](data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIi8+)',
      '![quote](https://example.com/a.png"onerror="alert(1))',
      '[bare](//example.net)',
      '[title](https://example.com "x\\" onmouseover=\\"alert(1)")',
      '&lt;script&gt;alert(1)&lt;/script&gt; and &#60;img src=x onerror=alert(1)&#62;',
      '<img src="https://example.com/x.png" onerror="alert(1)">',
      '<a href="https://example.com" target="_blank">raw</a>',
    ].join('\n\n'),
  );
  const attributes = attributesOf(el);
  expect(el.querySelector('script, iframe, object, embed, svg, form, input')).toBeNull();
  expect(attributes.filter(([name]) => name.startsWith('on'))).toEqual([]);
  expect(
    attributes
      .filter(([name]) => name === 'href' || name === 'src')
      .map(([, value]) => schemeOf(value))
      .filter((scheme) => ['javascript:', 'data:', 'vbscript:'].includes(scheme)),
  ).toEqual([]);
  expect(el.querySelector('[target]')).toBeNull();
  expect(
    [...el.querySelectorAll('a')]
      .filter((link) => schemeOf(link.getAttribute('href') ?? '').startsWith('http'))
      .map((link) => link.getAttribute('rel')),
    // The quoted picture is a link to it too (remote pictures are off).
  ).toEqual(['noopener noreferrer', 'noopener noreferrer', 'noopener noreferrer']);
  expect(el.textContent).toContain('<script>alert(1)</script>');
});
it('shows a description marked cannot nest as text, without an error', async () => {
  const handleError = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: ErrorHandler, useValue: { handleError } }],
  });
  const fixture = TestBed.createComponent(MarkdownView);
  fixture.componentRef.setInput('source', '>'.repeat(3000) + ' x');
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  expect([handleError.mock.calls, el.querySelector('.prose p')?.textContent]).toEqual([
    [],
    '>'.repeat(3000) + ' x',
  ]);
});

it('draws a mention with the current name of one of the issue’s people, and the stored label quietly for anyone else, with no id in the page', async () => {
  TestBed.resetTestingModule();
  const store = issuePeople([PEOPLE.anna]);
  TestBed.configureTestingModule({ providers: [store] });
  const fixture = TestBed.createComponent(MarkdownView);
  const olek = '019aa0c0-0000-7000-8000-00000000c003';
  fixture.componentRef.setInput(
    'source',
    `[@Anna](mention:user/${PEOPLE.anna.id}) and [@Olek B.](mention:user/${olek})`,
  );
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const drawn = () =>
    [...el.querySelectorAll('.wl-mention')].map((mention) => [
      mention.className,
      mention.textContent,
    ]);
  expect(drawn()).toEqual([
    ['wl-mention', `@${PEOPLE.anna.name}`],
    ['wl-mention wl-mention-left', '@Olek B.'],
  ]);
  expect([
    el.querySelector('a'),
    el.innerHTML.includes(olek),
    el.innerHTML.includes(PEOPLE.anna.id),
  ]).toEqual([null, false, false]);
  TestBed.inject(IssueStore).people.set([{ ...PEOPLE.anna, name: 'Anna Kowal' }]);
  await fixture.whenStable();
  expect(drawn()[0]).toEqual(['wl-mention', '@Anna Kowal']);
});

it('draws a live file’s picture past the sanitizer, opens the viewer on it by its raw address, and draws nothing for any other', async () => {
  const { AttachmentsStore } = await import('../attachments/attachments.store');
  const live = '019ad2c0-0000-7000-8000-000000000007';
  const gone = '019ad2c0-0000-7000-8000-000000000008';
  TestBed.resetTestingModule();
  const viewing = { set: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AttachmentsStore,
        useValue: {
          live: () => new Set([live]),
          sizes: () => new Map([[live, [1280, 853]]]),
          viewing,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(MarkdownView);
  fixture.componentRef.setInput(
    'source',
    `![pad-off-centre.png](/api/v1/attachments/${live})\n\n![old.png](/api/v1/attachments/${gone})`,
  );
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const pictures = [...el.querySelectorAll('img')];
  expect(
    pictures.map((image) => [
      image.getAttribute('src'),
      image.getAttribute('role'),
      image.getAttribute('tabindex'),
      image.getAttribute('aria-label'),
      // Its box reserved before it loads.
      image.getAttribute('width'),
      image.getAttribute('height'),
    ]),
  ).toEqual([
    [`/api/v1/attachments/${live}`, 'button', '0', 'Open pad-off-centre.png', '1280', '853'],
  ]);
  pictures[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(viewing.set).toHaveBeenCalledWith({ id: live, opener: pictures[0] });
});
