import { linkProse } from './prose-styles';

describe('linkProse', () => {
  it('links prose.css once and answers every ask when it has loaded', async () => {
    const said: string[] = [];
    void linkProse().then(() => said.push('first'));
    void linkProse().then(() => said.push('second'));
    // Spec files share the document and the module (the builder's isolate is false): an earlier spec may have linked it already.
    const links = document.head.querySelectorAll<HTMLLinkElement>('link[data-wl-prose]');
    expect([...links].map((link) => link.getAttribute('href'))).toEqual(['prose.css']);
    links[0]?.dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(said).toEqual(['first', 'second']));
  });
});
