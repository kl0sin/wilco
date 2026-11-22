import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { PersonLabel } from './person-label';

/** A sentence as the activity sets it (activity-list.ts `.value`). */
@Component({
  imports: [PersonLabel],
  template: `<p i18n>reassigned this to <app-person-label [person]="person" [size]="16" /></p>`,
  styles: `
    app-person-label {
      --value-label-display: inline;
      --value-label-white-space: normal;
    }
  `,
})
class InSentence {
  protected readonly person: PersonRef = {
    id: '019aa0c0-0000-7000-8000-000000000002',
    name: 'Piotr',
    image: null,
  };
}

async function render(person: PersonRef | null, more: Record<string, unknown> = {}) {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(PersonLabel);
  fixture.componentRef.setInput('person', person);
  for (const [name, value] of Object.entries(more)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const PIOTR: PersonRef = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const name = (el: HTMLElement) => el.querySelector('.name');

describe('PersonLabel', () => {
  it('shows the face and the name', async () => {
    const el = await render(PIOTR);
    expect([
      el.querySelector('app-face svg')?.getAttribute('data-face'),
      name(el)?.textContent?.trim(),
    ]).toEqual(['4', 'Piotr']);
    expect(el.querySelector('app-face svg')?.getAttribute('width')).toBe('20');
    expect(
      (await render(PIOTR, { size: 22 })).querySelector('app-face svg')?.getAttribute('width'),
    ).toBe('22');
  });

  it('says Unassigned with the empty face for null', async () => {
    const el = await render(null);
    expect([
      el.querySelector('app-face'),
      name(el)?.textContent?.trim(),
      name(el)?.classList.contains('none'),
    ]).toEqual([null, 'Unassigned', true]);
    const empty = el.querySelector('svg.empty');
    expect([empty?.getAttribute('aria-hidden'), empty?.getAttribute('width')]).toEqual([
      'true',
      '20',
    ]);
    expect(el.textContent?.trim()).toBe('Unassigned');
    // Another empty wording when the place says it otherwise.
    expect(name(await render(null, { empty: 'Nobody' }))?.textContent?.trim()).toBe('Nobody');
  });

  it('keeps a long name on its line with an ellipsis and the full name readable', async () => {
    const long =
      'Jan S. – test account for the maintenance crew and the central warehouse staff in Hamburg';
    const el = await render({ ...PIOTR, name: long });
    expect(long.length).toBeGreaterThan(80);
    expect([
      name(el)?.textContent?.trim(),
      el.getAttribute('title'),
      name(el)?.getAttribute('title'),
    ]).toEqual([long, null, null]);
    const style = getComputedStyle(name(el) as Element);
    expect([style.whiteSpace, style.overflow, style.textOverflow]).toEqual([
      'nowrap',
      'hidden',
      'ellipsis',
    ]);
  });

  it('keeps the face with the first word of the name in a sentence, the name still wrapping', async () => {
    TestBed.resetTestingModule();
    const fixture = TestBed.createComponent(InSentence);
    await fixture.whenStable();
    const label = (fixture.nativeElement as HTMLElement).querySelector(
      'app-person-label',
    ) as HTMLElement;
    expect([
      getComputedStyle(label).display,
      getComputedStyle(label).whiteSpace,
      getComputedStyle(name(label) as Element).whiteSpace,
    ]).toEqual(['inline', 'nowrap', 'normal']);
  });

  it('has no image role of its own when the face is decorative', async () => {
    const el = await render(PIOTR);
    expect(el.querySelectorAll('[role="img"]')).toHaveLength(0);
    expect(el.querySelector('app-face')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.textContent?.replace(/\s+/g, ' ').trim()).toBe('Piotr');
  });

  it('draws the face alone, named by the person, with faceOnly; the empty face named Unassigned', async () => {
    const el = await render(PIOTR, { faceOnly: true, size: 22 });
    expect([
      name(el),
      el.querySelector('app-face')?.getAttribute('role'),
      el.querySelector('app-face')?.getAttribute('aria-label'),
      el.textContent?.trim(),
    ]).toEqual([null, 'img', 'Piotr', '']);
    const none = await render(null, { faceOnly: true, size: 22 });
    const empty = none.querySelector('svg.empty');
    expect([
      name(none),
      empty?.getAttribute('role'),
      empty?.getAttribute('aria-label'),
      empty?.getAttribute('aria-hidden') ?? null,
      empty?.getAttribute('width'),
      none.textContent?.trim(),
    ]).toEqual([null, 'img', 'Unassigned', null, '22', '']);
  });

  it('shows a photo when the person has one', async () => {
    const el = await render({ ...PIOTR, image: 'https://photos.example.com/piotr.png' });
    expect(el.querySelector('app-face img')?.getAttribute('src')).toBe(
      'https://photos.example.com/piotr.png',
    );
  });
});
