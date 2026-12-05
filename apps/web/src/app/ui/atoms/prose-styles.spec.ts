import { linkProse } from './prose-styles';

const links = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[data-wl-prose]')];

describe('linkProse', () => {
  // Spec files share the document and the module (the builder's isolate is false): an earlier spec may have linked it already, never loaded.
  it('takes away a sheet that has not loaded in two seconds, so the next ask links it again', async () => {
    const earlier = linkProse();
    links()[0]?.dispatchEvent(new Event('error'));
    await earlier;
    vi.useFakeTimers();
    try {
      const first = linkProse();
      const stalled = links()[0];
      await vi.advanceTimersByTimeAsync(2000);
      await first;
      expect(stalled?.isConnected).toBe(false);
      void linkProse();
      expect(links()).toHaveLength(1);
      expect(links()[0]).not.toBe(stalled);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes a failed sheet away, so the next ask links it again', async () => {
    const first = linkProse();
    const failed = links()[0];
    failed?.dispatchEvent(new Event('error'));
    await first;
    expect(failed?.isConnected).toBe(false);
    void linkProse();
    expect(links()).toHaveLength(1);
    expect(links()[0]).not.toBe(failed);
    links()[0]?.dispatchEvent(new Event('load'));
  });

  it('links prose.css once and answers every ask when it has loaded', async () => {
    const said: string[] = [];
    void linkProse().then(() => said.push('first'));
    void linkProse().then(() => said.push('second'));
    expect(links().map((link) => link.getAttribute('href'))).toEqual(['prose.css']);
    links()[0]?.dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(said).toEqual(['first', 'second']));
  });
});
