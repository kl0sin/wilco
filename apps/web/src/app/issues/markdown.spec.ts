import { allowRemoteImages } from '../session/remote-images';
import { renderMarkdown } from './markdown';

it('renders GitHub-flavoured Markdown', () => {
  const html = renderMarkdown(
    '# Steps\n\n1. Sign in\n2. Wait an hour\n\n| Expected | Actual |\n|---|---|\n| board | sign-in |\n\n~~old~~ **bold** https://example.com',
  );
  for (const part of [
    '<h3>Steps</h3>',
    '<ol>',
    '<table>',
    '<del>old</del>',
    '<strong>bold</strong>',
    '<a href="https://example.com" rel="noopener noreferrer">',
  ])
    expect(html).toContain(part);
});
it('shows raw HTML as text instead of passing it on', () => {
  const html = renderMarkdown('<div onclick="steal()">Hi</div>\n\nInline <b>bold</b> text');
  expect(html).not.toMatch(/<div|<b>/);
  expect(html).toContain('&lt;div onclick=&quot;steal()&quot;&gt;Hi&lt;/div&gt;');
  expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
});
it('keeps the state of a task list as the name of its box, and drops images that are not https', () => {
  const html = renderMarkdown(
    '- [x] done\n- [ ] open\n\n![map](https://example.com/map.png) ![bad](javascript:alert(2)) ![plain](http://example.com/a.png)',
  );
  expect(html).toContain(
    '<li class="task done"><span class="wl-checkbox wl-checkbox--disabled wl-checkbox--checked" role="img" aria-label="Done"></span>done</li>',
  );
  expect(html).toContain(
    '<li class="task"><span class="wl-checkbox wl-checkbox--disabled" role="img" aria-label="Not done"></span>open</li>',
  );
  expect(html).toContain('<a href="https://example.com/map.png" rel="noopener noreferrer">map</a>');
  expect(html).not.toMatch(/<img|javascript:|http:\/\/example|<input/);
});
it('draws a picture from another host as a link to it, its alt text or address as the words, unless the install lets remote pictures load', () => {
  const source =
    '![map](https://example.com/map.png) ![](https://example.com/b.png) [![build](https://example.com/badge.svg)](https://example.com/ci)';
  const off = renderMarkdown(source);
  allowRemoteImages(true);
  try {
    expect([off, renderMarkdown(source)]).toEqual([
      // A picture in a link is its words in that link, never a link in a link.
      '<p><a href="https://example.com/map.png" rel="noopener noreferrer">map</a> <a href="https://example.com/b.png" rel="noopener noreferrer">https://example.com/b.png</a> <a href="https://example.com/ci" rel="noopener noreferrer">build</a></p>\n',
      '<p><img src="https://example.com/map.png" alt="map"> <img src="https://example.com/b.png" alt=""> <a href="https://example.com/ci" rel="noopener noreferrer"><img src="https://example.com/badge.svg" alt="build"></a></p>\n',
    ]);
  } finally {
    allowRemoteImages(false);
  }
});
it('draws a task item as a read-only box in a loose list and keeps the rest of the item as it was', () => {
  const html = renderMarkdown(
    '- [x] **staging**, see [notes](https://example.com)\n\n- [ ] phone\n  - nested',
  );
  expect(html).toContain(
    '<li class="task done"><p><span class="wl-checkbox wl-checkbox--disabled wl-checkbox--checked" role="img" aria-label="Done"></span><strong>staging</strong>, see <a href="https://example.com" rel="noopener noreferrer">notes</a></p>',
  );
  expect(html).toMatch(
    /<li class="task"><p><span class="wl-checkbox wl-checkbox--disabled" role="img" aria-label="Not done"><\/span>phone<\/p>\n<ul>\n<li>nested<\/li>/,
  );
  expect(renderMarkdown('- plain item')).toContain('<li>plain item</li>');
});
it('lets no input of its own through: one written by hand stays text', () => {
  const html = renderMarkdown(
    '<input type="text" value="x">\n\n- <input type="checkbox" onclick="steal()"> by hand\n- [x] <input type="checkbox" checked> twice',
  );
  expect(html).not.toMatch(/<input|onclick="/);
  expect(html).toContain(
    '&lt;input type=&quot;checkbox&quot; onclick=&quot;steal()&quot;&gt; by hand',
  );
});
it('makes a code block focusable so a keyboard can scroll it', () => {
  expect(renderMarkdown('```ts\nconst a = 1;\n```\n\n    indented')).toBe(
    '<pre tabindex="0"><code class="language-ts">const a = 1;\n</code></pre>\n<pre tabindex="0"><code>indented\n</code></pre>\n',
  );
});
it('puts a table in a focusable box, so one wider than the card scrolls inside it', () => {
  expect(renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toMatch(
    /^<div class="table" tabindex="0"><table>[\s\S]*<\/table>\n?<\/div>\n$/,
  );
});
it("puts its headings under the card's own h2, so a # never makes a second h1 on the page", () => {
  const html = renderMarkdown(
    '# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six',
  );
  expect(html.match(/<h\d>[A-Za-z]+<\/h\d>/g)).toEqual([
    '<h3>One</h3>',
    '<h4>Two</h4>',
    '<h5>Three</h5>',
    '<h6>Four</h6>',
    '<h6>Five</h6>',
    '<h6>Six</h6>',
  ]);
});
it('keeps web and mail links, tells the browser to send no referrer, and makes other addresses text', () => {
  const html = renderMarkdown(
    '[site](https://example.com/a "Fleet") [old](http://example.org) [bare](//example.net/a) [mail](mailto:anna@example.com) [top](#steps) [data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==) [vb](vbscript:msgbox(1)) [file](file:///etc/passwd)',
  );
  expect(html).toContain(
    '<a href="https://example.com/a" rel="noopener noreferrer" title="Fleet">site</a>',
  );
  expect(html).toContain('<a href="http://example.org" rel="noopener noreferrer">old</a>');
  expect(html).toContain('<a href="//example.net/a" rel="noopener noreferrer">bare</a>');
  expect(html).toContain('<a href="mailto:anna@example.com" rel="noopener noreferrer">mail</a>');
  expect(html).toContain('<a href="#steps" rel="noopener noreferrer">top</a>');
  expect(html).toContain(' data vb file');
  expect(html).not.toMatch(/data:|vbscript:|file:/);
});
const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
it.each([
  ['a 3,000-deep quote', '>'.repeat(3000) + ' <b>x</b>'],
  ['3,000 quoted list items', '> - '.repeat(3000) + 'x'],
  ['a quote 50,000 characters deep', '>'.repeat(50000)],
  ['25,000 nested list items on one line', '- '.repeat(25000) + 'x'],
])('shows %s, which marked cannot nest, as escaped text', (_, source) => {
  expect(renderMarkdown(source)).toBe(`<p>${escaped(source)}</p>`);
});
it.each([
  ['quotes', (depth: number) => '>'.repeat(depth) + ' x'],
  ['quoted list items', (depth: number) => '> - '.repeat(depth / 2) + 'x'],
  ['list items on one line', (depth: number) => '- '.repeat(depth) + 'x'],
  ['ordered items on one line', (depth: number) => '1. '.repeat(depth) + 'x'],
  ['quoted list items without spaces', (depth: number) => '>- '.repeat(depth / 2) + 'x'],
  [
    'indented list items',
    (depth: number) =>
      Array.from({ length: depth }, (_, level) => '  '.repeat(level) + '- x').join('\n'),
  ],
])(
  'renders %s 256 levels deep and shows deeper ones as text, whatever stack is left',
  (_, nested) => {
    expect(renderMarkdown(nested(256))).toMatch(/^<(blockquote|ul|ol)>/);
    expect(renderMarkdown(nested(258))).toBe(`<p>${escaped(nested(258))}</p>`);
  },
);
it('renders emphasis 64 levels deep and shows deeper as text, whatever stack is left', () => {
  const nested = (depth: number) => '*a '.repeat(depth) + 'x' + ' a*'.repeat(depth);
  expect(renderMarkdown(nested(64))).toMatch(/^<p>(<em>a ){64}x/);
  expect(renderMarkdown(nested(65))).toBe(`<p>${escaped(nested(65))}</p>`);
  expect(renderMarkdown('*'.repeat(20000) + 'x' + '*'.repeat(20000))).toMatch(/^<p>\*{20000}x/);
});
it('still renders a list nested as deep as 50,000 characters allow', () => {
  let source = '';
  for (let level = 0; source.length < 50000; level++) source += '  '.repeat(level) + '- x\n';
  expect(renderMarkdown(source.slice(0, 50000))).toMatch(/^<ul>\n<li>x<ul>/);
});

describe('a mention in the stored form', () => {
  const ANNA = '019aa0c0-0000-7000-8000-00000000a001';
  const OLEK = '019aa0c0-0000-7000-8000-00000000c003';
  const names = new Map([[ANNA, 'Anna Kowal']]);

  it('draws "@" and the current name as text, never a link, with no id in the output', () => {
    const html = renderMarkdown(`Ask [@Anna K.](mention:user/${ANNA}) today.`, names);
    expect(html).toBe('<p>Ask <span class="wl-mention">@Anna Kowal</span> today.</p>\n');
    expect(html).not.toContain(ANNA);
  });

  it('draws the stored label, quiet, for a person not among the names, and escapes either', () => {
    expect(renderMarkdown(`[@Olek <b>B.</b> \\]](mention:user/${OLEK})`, names)).toBe(
      '<p><span class="wl-mention wl-mention-left">@Olek &lt;b&gt;B.&lt;/b&gt; ]</span></p>\n',
    );
    expect(renderMarkdown(`[@x](mention:user/${ANNA})`, new Map([[ANNA, '<i>A</i>']]))).toContain(
      '@&lt;i&gt;A&lt;/i&gt;',
    );
  });

  it('leaves a mention-shaped link in code as code, and a malformed one as its text', () => {
    expect(renderMarkdown(`\`[@Anna K.](mention:user/${ANNA})\``, names)).toContain(
      `<code>[@Anna K.](mention:user/${ANNA})</code>`,
    );
    expect(renderMarkdown('[@Anna K.](mention:user/not-an-id)', names)).toBe('<p>@Anna K.</p>\n');
  });
});

describe('files in the text (attachments design, "The link in stored text")', () => {
  const LIVE = '019ad2c0-0000-7000-8000-000000000007';
  const GONE = '019ad2c0-0000-7000-8000-000000000008';
  const source = `![pad-off-centre.png](/api/v1/attachments/${LIVE}) ![old.png](/api/v1/attachments/${GONE})\n\n[pad-sizes.csv](/api/v1/attachments/${LIVE}) and [gone.csv](/api/v1/attachments/${GONE} "title")`;

  it('draws a live file’s picture as a button that opens it, and its link; a file not in the list draws nothing', () => {
    const html = renderMarkdown(source, new Map(), new Set([LIVE]));
    expect(html).toContain(
      `<img src="/api/v1/attachments/${LIVE}" alt="pad-off-centre.png" class="wl-file" role="button" tabindex="0" aria-label="Open pad-off-centre.png">`,
    );
    expect(html).toContain(
      `<a href="/api/v1/attachments/${LIVE}" rel="noopener noreferrer">pad-sizes.csv</a>`,
    );
    expect(html).not.toContain(GONE);
    expect(html).not.toMatch(/old\.png|gone\.csv/);
  });

  it('gives a picture its size where known, so its box stands before it loads', () => {
    const html = renderMarkdown(source, new Map(), new Set([LIVE]), new Map([[LIVE, [1280, 853]]]));
    expect(html).toContain(`<img src="/api/v1/attachments/${LIVE}" width="1280" height="853" alt=`);
  });

  it('draws no file without the list (a text read outside its issue)', () => {
    expect(renderMarkdown(source)).not.toContain('/api/v1/attachments/');
  });
});

describe('text a customer wrote (Customer Service design; review of the evening, I1)', () => {
  const ANNA = '019ad2c0-0000-7000-8000-000000000001';

  it('never loads a picture from another host, whatever the install allows', () => {
    allowRemoteImages(true);
    try {
      const html = renderMarkdown(
        '![](https://tracker.example/x.png?r=14)',
        new Map(),
        new Set(),
        new Map(),
        true,
      );
      expect(html).not.toContain('<img');
      expect(html).toContain(
        '<a href="https://tracker.example/x.png?r=14" rel="noopener noreferrer">',
      );
    } finally {
      allowRemoteImages(false);
    }
  });

  it('draws a hand-written mention as its words, never a chip', () => {
    const html = renderMarkdown(
      `Ask [@Anna K.](mention:user/${ANNA})`,
      new Map([[ANNA, 'Anna Kowal']]),
      new Set(),
      new Map(),
      true,
    );
    expect(html).toBe('<p>Ask @Anna K.</p>\n');
  });

  it('keeps a single line break, as the portal draws it', () => {
    expect(renderMarkdown('Van 4\nstopped at 9', new Map(), new Set(), new Map(), true)).toBe(
      '<p>Van 4<br>stopped at 9</p>\n',
    );
    expect(renderMarkdown('Van 4\nstopped at 9')).toBe('<p>Van 4\nstopped at 9</p>\n');
  });
});
