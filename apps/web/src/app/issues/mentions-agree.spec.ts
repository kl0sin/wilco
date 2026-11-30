import { mentionForm, mentionsIn } from '@wilco/contracts';
import { Marked } from 'marked';
import corpus from './description-corpus.json';
import hostile from './description-hostile.json';
import mentions from './description-mentions.json';
import { mentionToken } from './markdown';

// The API's parser and marked with the mention tokenizer find the same mentions (For you design, call 42): a disagreement is a ghost ask or a silent miss. Over the corpus, the mention documents, the fixtures below, and every corpus document with the stored form put at the start and at the end of its lines.

const ANNA = '019aa0c0-0000-7000-8000-00000000a001';
const form = mentionForm(ANNA, 'Anna K.');

// marked as the read view and the editor take it: GitHub flavour with the mention tokenizer (the editor's node reads with the same matcher).
const marked = new Marked({ gfm: true, extensions: [mentionToken] });

function lexed(markdown: string): string[] {
  const found: string[] = [];
  // Every token at every depth, whatever holds it (inline tokens, list items, table cells).
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    const token = value as { type?: string; id?: string };
    if (token.type === 'mention' && token.id) found.push(token.id);
    Object.values(value).forEach(walk);
  };
  walk(marked.lexer(markdown));
  return [...new Set(found)];
}

const FIXTURES: Record<string, string> = {
  'indented code inside a list': `- item\n\n      ${form}\n- next`,
  'a fence inside a list': `1. step\n   \`\`\`\n   ${form}\n   \`\`\`\n2. ${form}`,
  'an HTML block': `<details>\n<summary>x</summary>\n${form}\n</details>\n\nafter`,
  'an HTML block of kind 7': `<custom-tag>\n${form}\n\n${form}`,
  'an HTML comment over lines': `<!-- a\n${form}\n-->`,
  'reference-style links': `[x][ref] and ${form}\n\n[ref]: https://example.com "t"`,
  'a definition naming a mention': `[ref]: https://example.com\n${form}`,
  'a mention inside link text': `[see ${form} here](https://example.com)`,
  'a mention in an image': `![${form}](https://example.com/a.png)`,
  'a code span over two lines': `a \`x\n${form}\` b`,
  'a lone backtick': `a \` ${form}`,
  'an escaped bracket': `\\${form} and \\\\${form}`,
  'a kept block': `<div>raw</div>\n\n${form}`,
  'a mention in a table with code': `| a | b |\n|---|---|\n| \`${form}\` | ${form} |`,
  'an autolink and inline HTML': `<https://example.com/${form}> <span title="${form}">x</span>`,
  'a quote with code': `>     ${form}\n\n> ${form}`,
  // A label holds what would be a hole in prose: the mention's own span is read first, as marked's extension is.
  'a backtick in a label': `[@a\`b](mention:user/${ANNA}) and \`c\``,
  'a tag in a label': `[@a <b> c](mention:user/${ANNA})`,
  'an address in a label': `[@see https://x.y](mention:user/${ANNA})`,
  'a www address in a label': `[@a www.x.y](mention:user/${ANNA})`,
  'a comment opening in a label': `[@a <!-- x](mention:user/${ANNA}) -->`,
  'an autolink in a label': `[@a <https://x.y>](mention:user/${ANNA})`,
  // A link's destination is not prose; a `](` that opens no link is.
  'a mention in a link destination': `[x](https://a.com/${form})`,
  'a mention in a link title': `[x](https://a.com "${form}")`,
  'a bracket and parenthesis that open no link': `a](b) ${form} and \\[x](${form})`,
  'an escaped bracket before a mention in parentheses': `\\[x]([@Anna](mention:user/${ANNA}))`,
  'a bare address in parentheses': `(https://a.com/[@Anna](mention:user/${ANNA}))`,
  'a mention in link text and its destination': `[see ${form} here](https://a.com/[@A](mention:user/${ANNA}))`,
  'a reference link beside a mention': `[x][r] ${form}\n\n[r]: https://example.com`,
  'a definition whose title is a mention': `[r]: <https://example.com> "${form}"\n\n[x][r]`,
};

const spliced = (markdown: string): string[] => {
  const lines = markdown.split('\n');
  const out: string[] = [];
  const step = Math.max(1, Math.floor(lines.length / 40));
  for (let i = 0; i < lines.length; i += step) {
    out.push([...lines.slice(0, i), form + lines[i], ...lines.slice(i + 1)].join('\n'));
    out.push([...lines.slice(0, i), `${lines[i]} ${form}`, ...lines.slice(i + 1)].join('\n'));
  }
  return out;
};

describe('mentionsIn and marked', () => {
  it('agree on the corpus and the mention documents', () => {
    const all = [...corpus, ...hostile, ...mentions];
    expect(
      all
        .filter(({ markdown }) => mentionsIn(markdown).join() !== lexed(markdown).join())
        .map(({ name }) => name),
    ).toEqual([]);
    expect(
      mentions.filter(({ markdown }) => !lexed(markdown).length).map(({ name }) => name),
    ).toEqual(['M7 a mention-shaped link in code']);
  });

  it.each(Object.entries(FIXTURES))('agree on %s', (_name, markdown) => {
    expect(mentionsIn(markdown)).toEqual(lexed(markdown));
  });

  it('agree on every corpus document with a mention put at the start and the end of its lines', () => {
    const disagree = [...corpus, ...hostile].flatMap(({ name, markdown }) =>
      spliced(markdown.replace(/\r\n?/g, '\n'))
        .filter((text) => mentionsIn(text).join() !== lexed(text).join())
        .map((text) => `${name}: ${JSON.stringify(text.slice(0, 400))}`),
    );
    expect(disagree).toEqual([]);
  });
});
