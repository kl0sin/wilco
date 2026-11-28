import { TestBed } from '@angular/core/testing';
import type { EpicColor } from '@wilco/contracts';
import { TypeIcon } from './type-icon';

async function render(
  icon: string,
  color?: EpicColor | null,
  bound = color !== undefined,
): Promise<SVGElement | null> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(TypeIcon);
  fixture.componentRef.setInput('icon', icon);
  fixture.componentRef.setInput('name', icon);
  if (bound) fixture.componentRef.setInput('color', color);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).querySelector('svg');
}

const tone = (svg: SVGElement | null) => svg?.style.getPropertyValue('--type-icon-tone');

describe('TypeIcon', () => {
  it.each(['indigo', 'violet', 'plum', 'olive', 'moss'] as const)(
    'draws an issue’s epic glyph in its colour %s, on the 14 px box of every type',
    async (color) => {
      const svg = await render('epic', color);
      expect([tone(svg), svg?.getAttribute('width'), svg?.getAttribute('height')]).toEqual([
        `var(--epic-${color}-ink)`,
        '14',
        '14',
      ]);
    },
  );

  it('draws an issue’s epic with no colour known in the default colour', async () => {
    expect(tone(await render('epic', null))).toBe('var(--epic-indigo-ink)');
  });

  it('keeps the type’s own tone for a type on its own, and for any other type of an issue', async () => {
    expect([
      tone(await render('epic')),
      tone(await render('epic', undefined, true)),
      tone(await render('task', 'violet')),
    ]).toEqual(['', '', '']);
  });
});
