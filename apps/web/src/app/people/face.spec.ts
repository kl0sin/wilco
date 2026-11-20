import { TestBed } from '@angular/core/testing';
import { ANNA } from '../session/testing';
import { Face } from './face';

async function render(person: { id: string; name: string; image: string | null }, size?: number) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(Face);
  fixture.componentRef.setInput('person', person);
  if (size !== undefined) fixture.componentRef.setInput('size', size);
  await fixture.whenStable();
  return { fixture, host: fixture.nativeElement as HTMLElement };
}
const drawn = (host: HTMLElement) => host.querySelector('svg')?.getAttribute('data-face');

describe('Face', () => {
  it('draws the face the id picks, in tokens only, named after the person', async () => {
    const { host } = await render(ANNA.user);
    expect(drawn(host)).toBe('3');
    expect(host.innerHTML).toContain('var(--face-3');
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
    expect((await render(ANNA.user)).host.querySelector('svg')?.getAttribute('width')).toBe('22');
    expect((await render(ANNA.user, 30)).host.querySelector('svg')?.getAttribute('width')).toBe(
      '30',
    );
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
});
