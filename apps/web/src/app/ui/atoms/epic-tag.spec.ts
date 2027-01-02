import { TestBed } from '@angular/core/testing';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from './epic-tag';

const LONG = 'Driver app works offline in tunnels and car parks';

async function render(epic: EpicRef, name?: 'shown' | 'hidden'): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(EpicTag);
  fixture.componentRef.setInput('epic', epic);
  if (name) fixture.componentRef.setInput('name', name);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('EpicTag', () => {
  it.each(['indigo', 'violet', 'plum', 'olive', 'moss'] as const)(
    'takes its colour %s from the epic',
    async (color) => {
      const el = await render({ key: 'DSP-180', title: 'Billing export', color });
      expect(el.getAttribute('data-color')).toBe(color);
    },
  );

  it('shows the outlined glyph and the name, whole in its title, hidden from screen readers', async () => {
    const el = await render({ key: 'DSP-193', title: 'Billing export', color: 'plum' });
    expect([
      el.getAttribute('title'),
      el.getAttribute('aria-hidden'),
      el.querySelector('svg path')?.getAttribute('d'),
      el.querySelector('svg')?.getAttribute('fill'),
      el.querySelector('.name')?.textContent,
      el.textContent?.trim(),
    ]).toEqual([
      'Billing export',
      'true',
      'M2.5 4h9M2.5 7h9M2.5 10h6',
      'none',
      'Billing export',
      'Billing export',
    ]);
  });

  it('hides the name on request and keeps it in the title', async () => {
    const el = await render({ key: 'DSP-180', title: LONG, color: 'violet' }, 'hidden');
    expect([
      el.getAttribute('data-name'),
      el.querySelector('.name'),
      el.querySelector('svg') !== null,
      el.textContent?.trim(),
      el.getAttribute('title'),
    ]).toEqual(['hidden', null, true, '', LONG]);
  });

  it('wraps a long name in whole words inside the width its caller gives', async () => {
    const el = await render({ key: 'DSP-180', title: LONG, color: 'violet' });
    const host = getComputedStyle(el);
    const name = getComputedStyle(el.querySelector('.name')!);
    expect([
      host.getPropertyValue('max-inline-size'),
      host.getPropertyValue('min-inline-size'),
      host.whiteSpace,
      name.overflowWrap,
      name.textOverflow,
      el.querySelector('.name')?.textContent,
    ]).toEqual(['100%', '0px', 'normal', 'anywhere', 'clip', LONG]);
  });
});
