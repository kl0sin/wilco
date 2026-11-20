import { renderMarkdown } from './markdown';

it('renders GitHub-flavoured Markdown', () => {
  const html = renderMarkdown(
    '# Steps\n\n1. Sign in\n2. Wait an hour\n\n| Expected | Actual |\n|---|---|\n| board | sign-in |\n\n~~old~~ **bold** https://example.com',
  );
  for (const part of [
    '<h1>Steps</h1>',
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
it('keeps the state of a task list as text, and drops images that are not https', () => {
  const html = renderMarkdown(
    '- [x] done\n- [ ] open\n\n![map](https://example.com/map.png) ![bad](javascript:alert(2)) ![plain](http://example.com/a.png)',
  );
  expect(html).toContain('<li>[x] done</li>');
  expect(html).toContain('<li>[ ] open</li>');
  expect(html).toContain('<img src="https://example.com/map.png" alt="map">');
  expect(html).not.toMatch(/javascript:|http:\/\/example|<input/);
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
it('still renders a list nested as deep as 50,000 characters allow', () => {
  let source = '';
  for (let level = 0; source.length < 50000; level++) source += '  '.repeat(level) + '- x\n';
  expect(renderMarkdown(source.slice(0, 50000))).toMatch(/^<ul>\n<li>x<ul>/);
});
