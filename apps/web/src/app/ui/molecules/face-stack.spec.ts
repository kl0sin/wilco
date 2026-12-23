import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { FaceStack } from './face-stack';

const PEOPLE: PersonRef[] = [
  { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Piotr', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Tom R.', image: null },
  { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Jan S.', image: null },
];

async function render(people: readonly PersonRef[], decorative = false) {
  const fixture = TestBed.createComponent(FaceStack);
  fixture.componentRef.setInput('people', people);
  fixture.componentRef.setInput('decorative', decorative);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return {
    host,
    named: [host.getAttribute('role'), host.getAttribute('aria-label')],
    faces: [...host.querySelectorAll('app-face')],
  };
}

describe('FaceStack', () => {
  it('is one image that names the people, with faces that say nothing themselves', async () => {
    const { named, faces } = await render(PEOPLE.slice(0, 2));
    expect(named).toEqual(['img', 'Recently active: Anna K., Piotr']);
    expect(
      faces.map((face) => [
        face.getAttribute('role'),
        face.getAttribute('aria-label'),
        face.getAttribute('aria-hidden'),
        face.querySelector('svg')?.getAttribute('width'),
      ]),
    ).toEqual([
      [null, null, 'true', '24'],
      [null, null, 'true', '24'],
    ]);
  });

  it.each([
    [1, 'Recently active: Anna K.'],
    [3, 'Recently active: Anna K., Piotr, Tom R.'],
  ])('names %i people', async (count, label) => {
    const { named, faces } = await render(PEOPLE.slice(0, count));
    expect([named[1], faces.length]).toEqual([label, count]);
  });

  it('shows at most three faces and no "+N", whoever else was active', async () => {
    const { named, host, faces } = await render(PEOPLE);
    expect([faces.length, named[1], host.textContent?.includes('+')]).toEqual([
      3,
      'Recently active: Anna K., Piotr, Tom R.',
      false,
    ]);
  });

  it('lists the names in the words of the app’s locale', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: 'pl' }] });
    const { named } = await render(PEOPLE.slice(0, 3));
    expect(named[1]).toBe('Recently active: Anna K., Piotr i Tom R.');
  });

  it('has no role and no name when decorative, for a control that names the people itself (minors line 123)', async () => {
    const { named, faces } = await render(PEOPLE.slice(0, 2), true);
    expect([named, faces.length]).toEqual([[null, null], 2]);
  });

  it('renders nothing, and no image, when nobody was active', async () => {
    const { named, faces } = await render([]);
    expect([named, faces.length]).toEqual([[null, null], 0]);
  });
});
