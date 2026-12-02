import { draftOf, firstLineOf, nextReleaseName } from './releases.service.js';

describe('a release’s name, first line and draft', () => {
  it('raises the newest name’s second number and drops the rest; the first is 1.0', () => {
    expect(nextReleaseName(undefined)).toBe('1.0');
    expect(nextReleaseName('2.3.1')).toBe('2.4');
    expect(nextReleaseName('2.3')).toBe('2.4');
    expect(nextReleaseName('2.9')).toBe('2.10');
    expect(nextReleaseName('3')).toBe('3.1');
    expect(nextReleaseName('spring')).toBe('1.0');
  });

  it('takes the description’s first line of words, without Markdown’s marks', () => {
    expect(firstLineOf('')).toBeNull();
    expect(firstLineOf('\n\n  \n')).toBeNull();
    expect(firstLineOf('Signature pads that stay centred.\n\n### New')).toBe(
      'Signature pads that stay centred.',
    );
    expect(firstLineOf('\n### New\n- Pad rotation (DSP-221)')).toBe('New');
    expect(firstLineOf('- **Faster** route sheets')).toBe('Faster route sheets');
  });

  it('drafts New and Fixes, a heading only when it has issues, with no empty first line', () => {
    expect(
      draftOf([
        { key: 'DSP-221', title: 'Keep the pad centred', section: 'new' },
        { key: 'DSP-230', title: 'Route sheet prints the old depot', section: 'fixes' },
        { key: 'DSP-224', title: 'Keep the map tiles', section: 'new' },
      ]),
    ).toBe(
      '### New\n- Keep the pad centred (DSP-221)\n- Keep the map tiles (DSP-224)\n\n### Fixes\n- Route sheet prints the old depot (DSP-230)',
    );
    expect(draftOf([{ key: 'DSP-230', title: 'Old depot', section: 'fixes' }])).toBe(
      '### Fixes\n- Old depot (DSP-230)',
    );
    expect(draftOf([])).toBe('');
  });
});
