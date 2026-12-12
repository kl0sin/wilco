import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { PresenceLine } from './presence-line';

const PEOPLE: PersonRef[] = [
  { id: '019aa0c0-0000-7000-8000-000000000005', name: 'Maja W.', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Piotr', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Jan S.', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Tom R.', image: null },
];

async function render(people: readonly PersonRef[], idea = false) {
  const fixture = TestBed.createComponent(PresenceLine);
  fixture.componentRef.setInput('people', people);
  fixture.componentRef.setInput('idea', idea);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  const words = () => host.querySelector('.words')?.textContent?.replace(/\s+/g, ' ').trim();
  const button = () => host.querySelector<HTMLButtonElement>('button.faces');
  const list = () => document.querySelector('.names');
  return { fixture, host, words, button, list };
}

describe('PresenceLine (live updates design, "Presence")', () => {
  afterEach(() => document.querySelectorAll('app-presence-line').forEach((el) => el.remove()));

  it('draws nothing for nobody', async () => {
    const { host, button } = await render([]);
    expect(button()).toBeNull();
    expect(host.classList.contains('shown')).toBe(false);
  });

  it('names one, two and three people, from four the first two and others; at most three faces, never a count', async () => {
    const said: (string | undefined)[] = [];
    for (const n of [1, 2, 3, 4]) {
      const { words, host } = await render(PEOPLE.slice(0, n));
      said.push(words());
      expect(host.querySelectorAll('app-face').length).toBe(Math.min(n, 3));
      expect(host.textContent).not.toMatch(/\d/);
    }
    expect(said).toEqual([
      'Maja W. is looking at this issue.',
      'Maja W. and Piotr are looking at this issue.',
      'Maja W., Piotr and Jan S. are looking at this issue.',
      'Maja W., Piotr and others are looking at this issue.',
    ]);
  });

  it('is a button named for everyone that lists them all; Escape closes the list and focus stays on the button', async () => {
    const { fixture, button, list } = await render(PEOPLE);
    const faces = button() as HTMLButtonElement;
    expect(faces.getAttribute('aria-label')).toBe(
      'Looking at this issue: Maja W., Piotr, Jan S., and Tom R.',
    );
    expect(faces.querySelector('app-face-stack')?.getAttribute('role')).toBeNull();
    expect(faces.getAttribute('aria-expanded')).toBe('false');
    faces.focus();
    faces.click();
    await fixture.whenStable();
    expect(faces.getAttribute('aria-expanded')).toBe('true');
    expect(faces.hasAttribute('data-takes-escape')).toBe(true);
    expect([...(list()?.querySelectorAll('li') ?? [])].map((li) => li.textContent?.trim())).toEqual(
      ['Maja W.', 'Piotr', 'Jan S.', 'Tom R.'],
    );
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(list()).toBeNull();
    expect(faces.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(faces);
  });

  it('says idea on an idea’s page, in the words, the button’s name and the list (review 2026-12-12)', async () => {
    const said: (string | undefined)[] = [];
    for (const n of [1, 2, 3, 4]) said.push((await render(PEOPLE.slice(0, n), true)).words());
    expect(said).toEqual([
      'Maja W. is looking at this idea.',
      'Maja W. and Piotr are looking at this idea.',
      'Maja W., Piotr and Jan S. are looking at this idea.',
      'Maja W., Piotr and others are looking at this idea.',
    ]);
    const { fixture, button, list } = await render(PEOPLE.slice(0, 1), true);
    expect(button()?.getAttribute('aria-label')).toBe('Looking at this idea: Maja W.');
    button()?.click();
    await fixture.whenStable();
    expect(list()?.querySelector('.head')?.textContent?.trim()).toBe('Looking at this idea now');
  });

  it('closes the list when the last person leaves', async () => {
    const { fixture, button, list } = await render(PEOPLE.slice(0, 1));
    button()?.click();
    await fixture.whenStable();
    expect(list()).not.toBeNull();
    fixture.componentRef.setInput('people', []);
    await fixture.whenStable();
    expect(list()).toBeNull();
  });
});
