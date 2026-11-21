import { TestBed } from '@angular/core/testing';
import { ANNA } from '../../session/testing';
import { Face, type FaceDrawing, type FaceSize } from './face';

async function render(
  person: { id: string; name: string; image: string | null },
  size?: FaceSize,
  more: { drawing?: FaceDrawing | null; decorative?: boolean } = {},
) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(Face);
  fixture.componentRef.setInput('person', person);
  if (size !== undefined) fixture.componentRef.setInput('size', size);
  for (const [name, value] of Object.entries(more)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}
const drawn = (host: HTMLElement) => host.querySelector('svg')?.getAttribute('data-face');

describe('Face', () => {
  it('draws the face the id picks, coloured by its stylesheet, named after the person', async () => {
    const { host } = await render(ANNA.user);
    expect(drawn(host)).toBe('3');
    expect(host.querySelectorAll('[style]')).toHaveLength(0);
    expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect([host.getAttribute('role'), host.getAttribute('aria-label')]).toEqual([
      'img',
      'Anna K.',
    ]);
    expect(
      drawn((await render({ ...ANNA.user, id: '019aa0c0-0000-7000-8000-000000000002' })).host),
    ).toBe('4');
  });
  it('is 22 px unless told otherwise', async () => {
    const box = async (size?: FaceSize) => {
      const svg = (await render(ANNA.user, size)).host.querySelector('svg');
      return [svg?.getAttribute('width'), svg?.getAttribute('height')];
    };
    expect(await box()).toEqual(['22', '22']);
    expect(await box(30)).toEqual(['30', '30']);
  });
  it.each([
    ['no image', null],
    ['plain http', 'http://photos.example.com/anna.png'],
    ['a data URL', 'data:image/png;base64,AAAA'],
    ['a relative path', '/anna.png'],
    ['a script URL', 'javascript:alert(1)'],
  ])('draws the face for %s', async (_, image) => {
    const { host } = await render({ ...ANNA.user, image });
    expect([host.querySelector('img'), drawn(host)]).toEqual([null, '3']);
  });
  it('shows the photo when there is one, and the drawing when the photo fails', async () => {
    const { fixture, host } = await render({
      ...ANNA.user,
      image: 'https://photos.example.com/anna.png',
    });
    const photo = host.querySelector('img');
    expect([
      photo?.getAttribute('src'),
      photo?.getAttribute('referrerpolicy'),
      photo?.getAttribute('alt'),
    ]).toEqual(['https://photos.example.com/anna.png', 'no-referrer', '']);
    expect(host.querySelector('svg')).toBeNull();
    photo?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(host.querySelector('img')).toBeNull();
    expect(drawn(host)).toBe('3');
  });
  it('draws the drawing it is told to, whoever the person is', async () => {
    const drawings: (string | null | undefined)[] = [];
    for (const drawing of [1, 2, 3, 4] as const) {
      drawings.push(drawn((await render(ANNA.user, 24, { drawing })).host));
    }
    expect(drawings).toEqual(['1', '2', '3', '4']);
  });
  it('draws the rule face: the bolt, in the rule colours, never a photo', async () => {
    const { host } = await render(
      { ...ANNA.user, name: 'Automation', image: 'https://photos.example.com/anna.png' },
      30,
      { drawing: 'rule' },
    );
    expect([
      host.querySelector('img'),
      drawn(host),
      host.querySelectorAll('path').length,
      host.getAttribute('aria-label'),
    ]).toEqual([null, 'rule', 1, 'Automation']);
  });
  it('paints the tone from faceTone independently of the drawing', async () => {
    const look = async (id: string) => {
      const svg = (await render({ ...ANNA.user, id })).host.querySelector('svg');
      return [svg?.getAttribute('data-face'), svg?.getAttribute('data-tone')];
    };
    // Anna K. and Tom R. of the fixtures: drawings 3 and 2, both in tone 4.
    expect(await look('019aa0c0-0000-7000-8000-000000000001')).toEqual(['3', '4']);
    expect(await look('019aa0c0-0000-7000-8000-000000000004')).toEqual(['2', '4']);
    // Jan S.: drawing 1 in tone 3, which takes the tile's shade (there is no --face-3-shade).
    expect(await look('019aa0c0-0000-7000-8000-000000000003')).toEqual(['1', '3']);
  });
  it('keeps the drawing its own tone when the drawing is told: the sign-in backdrop is unchanged', async () => {
    for (const drawing of [1, 2, 3, 4] as const) {
      const svg = (await render(ANNA.user, 24, { drawing })).host.querySelector('svg');
      expect([svg?.getAttribute('data-face'), svg?.getAttribute('data-tone')]).toEqual([
        String(drawing),
        String(drawing),
      ]);
    }
    const rule = (await render(ANNA.user, 24, { drawing: 'rule' })).host.querySelector('svg');
    expect(rule?.getAttribute('data-tone')).toBeNull();
  });
  it('says nothing when it is decorative: the stack or the line around it names the person', async () => {
    const { host } = await render(ANNA.user, 24, { decorative: true });
    expect([
      host.getAttribute('role'),
      host.getAttribute('aria-label'),
      host.getAttribute('aria-hidden'),
    ]).toEqual([null, null, 'true']);
  });
});
