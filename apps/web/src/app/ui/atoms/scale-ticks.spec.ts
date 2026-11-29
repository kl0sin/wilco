import { TestBed } from '@angular/core/testing';
import { ScaleTicks } from './scale-ticks';

const LEVELS = ['very low', 'low', 'medium', 'high', 'very high'];

async function render(level: string | null, levels: readonly string[] = LEVELS, label = 'Impact') {
  const fixture = TestBed.createComponent(ScaleTicks);
  fixture.componentRef.setInput('label', label);
  fixture.componentRef.setInput('levels', levels);
  fixture.componentRef.setInput('level', level);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const ticks = [...el.querySelectorAll('.ticks i')];
  return {
    el,
    ticks: ticks.length,
    filled: ticks.filter((tick) => tick.classList.contains('on')).length,
    word: el.querySelector('.word.shown')?.textContent?.trim(),
    read: el.querySelector('.sr')?.textContent?.trim(),
  };
}

describe('ScaleTicks', () => {
  it.each([
    ['very low', 1],
    ['medium', 3],
    ['very high', 5],
  ])(
    'draws %s as five ticks filled to its place among the levels, then the word',
    async (level, filled) => {
      const drawn = await render(level);
      expect([drawn.ticks, drawn.filled, drawn.word]).toEqual([5, filled, level]);
    },
  );

  it('draws as many ticks as the field has active options, and the word in lower case', async () => {
    const drawn = await render('Urgent', ['Low', 'High', 'Urgent']);
    expect([drawn.ticks, drawn.filled, drawn.word]).toEqual([3, 3, 'urgent']);
  });

  it('in an idea’s Details (bare), shows the word as the option is written, as the rail’s other selects do (review 5, point 8)', async () => {
    const fixture = TestBed.createComponent(ScaleTicks);
    fixture.componentRef.setInput('label', 'Impact');
    fixture.componentRef.setInput('bare', true);
    fixture.componentRef.setInput('levels', ['Low', 'Medium', 'Very high']);
    fixture.componentRef.setInput('level', 'Very high');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      el.querySelector('.word.shown')?.textContent?.trim(),
      el.querySelector('.sr')?.textContent?.trim(),
    ]).toEqual(['Very high', 'Impact: Very high']);
  });

  it('hides the ticks and the drawn words from screen readers, and reads the field and its level as one phrase', async () => {
    const { el, read } = await render('very high');
    expect(read).toBe('Impact: very high');
    expect(el.querySelector('.ticks')?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(el.querySelector('.label')?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(el.querySelector('.word.shown')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('keeps the drawn name and word apart by a space, so the shown words read as two (label in name, WCAG 2.5.3)', async () => {
    const { el } = await render('very high');
    expect(el.querySelector('.label')?.nextSibling?.textContent).toBe(' ');
  });

  it('holds every level’s word in the word’s place, only its own shown, so the slot is as wide as the widest word whatever the level', async () => {
    const { el } = await render('low');
    const words = [...el.querySelectorAll('.word')];
    expect([
      words.map((word) => word.textContent?.trim()),
      words.map((word) => word.classList.contains('shown')),
    ]).toEqual([LEVELS, [false, true, false, false, false]]);
  });

  it('draws a level the field no longer offers as its word with no tick filled, and no level as empty ticks with the field alone read', async () => {
    const retired = await render('enormous');
    expect([retired.ticks, retired.filled, retired.word, retired.read]).toEqual([
      5,
      0,
      'enormous',
      'Impact: enormous',
    ]);
    TestBed.resetTestingModule();
    const none = await render(null);
    expect([none.ticks, none.filled, none.word, none.read]).toEqual([5, 0, undefined, 'Impact']);
  });
});
