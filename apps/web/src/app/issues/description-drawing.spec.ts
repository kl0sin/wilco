import { canonical } from './description-drawing';

const read = (html: string) => canonical({ html, fromEditor: false });

describe('the canonical drawing', () => {
  it('tells apart what a reader sees apart: code text to the space, a line break from a soft wrap, two lists from one, a link and its address', () => {
    expect([
      read('<pre><code>a  b\n```\nc\n</code></pre>') ===
        read('<pre><code>a b\n```\nc</code></pre>'),
      read('<p>one<br>two</p>') === read('<p>one two</p>'),
      read('<ul><li>a</li></ul><ul><li>b</li></ul>') === read('<ul><li>a</li><li>b</li></ul>'),
      read('<p><a href="mailto:x@y.z">x@y.z</a></p>') === read('<p>x@y.z</p>'),
      read('<p><strong><em>x</em></strong> y</p>') === read('<p><em><strong>x</strong></em> y</p>'),
      canonical({ html: '<p>one<span data-soft-break=""> </span>two</p>', fromEditor: true }) ===
        read('<p>one\ntwo</p>'),
      // A bullet item holding a task list is not a task itself.
      read('<ul><li>parent<ul><li><input type="checkbox" checked> done</li></ul></li></ul>') ===
        canonical({
          html: '<ul><li><p>parent</p><ul data-type="taskList"><li data-checked="true"><label><input type="checkbox"></label><div><p>done</p></div></li></ul></li></ul>',
          fromEditor: true,
        }),
    ]).toEqual([false, false, false, false, true, true, true]);
  });

  it('reads the editor’s mention and marked’s link to the reserved form as the same words, and either apart from a web link or plain text', () => {
    const id = '019aa0c0-0000-7000-8000-00000000a001';
    const editor = canonical({
      html: '<p>Ask <span class="wl-mention">@Anna K.</span></p>',
      fromEditor: true,
    });
    expect([
      editor === read(`<p>Ask <a href="mention:user/${id}">@Anna K.</a></p>`),
      editor === read('<p>Ask <a href="https://example.com">@Anna K.</a></p>'),
      editor === read('<p>Ask @Anna K.</p>'),
      editor.includes(id),
    ]).toEqual([true, false, false, false]);
  });
});
