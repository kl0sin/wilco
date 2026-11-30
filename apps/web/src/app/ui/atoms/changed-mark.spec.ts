import { TestBed } from '@angular/core/testing';
import { ChangedMark } from './changed-mark';

describe('ChangedMark', () => {
  async function render() {
    const fixture = TestBed.createComponent(ChangedMark);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('is an image named for what it means', async () => {
    const host = await render();
    const image = host.querySelector('[role="img"]');
    expect(image?.getAttribute('aria-label')).toBe('Changed since your last visit');
  });

  it('takes another name where it means something else (For you: "Something new for you")', async () => {
    const fixture = TestBed.createComponent(ChangedMark);
    fixture.componentRef.setInput('label', 'Something new for you');
    await fixture.whenStable();
    const image = (fixture.nativeElement as HTMLElement).querySelector('[role="img"]');
    expect(image?.getAttribute('aria-label')).toBe('Something new for you');
  });

  it('has no colour-only meaning: the beacon shape, a dot with two waves each side, unlike every status glyph', async () => {
    const host = await render();
    expect(host.querySelectorAll('svg circle')).toHaveLength(1);
    // The four waves are one path of four open arcs, not a filled shape.
    const waves = host.querySelector('svg path')?.getAttribute('d') ?? '';
    expect(waves.match(/M/g)).toHaveLength(4);
    expect(host.querySelector('svg')?.getAttribute('fill')).toBe('none');
  });

  it('comes in the card size and the line size', async () => {
    const fixture = TestBed.createComponent(ChangedMark);
    fixture.componentRef.setInput('size', 'line');
    await fixture.whenStable();
    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg');
    expect([svg?.getAttribute('width'), svg?.getAttribute('height')]).toEqual(['14', '9']);
    const card = (await render()).querySelector('svg');
    expect([card?.getAttribute('width'), card?.getAttribute('height')]).toEqual(['16', '11']);
  });

  it('is decorative where words beside it say what it means, and quiet in a control', async () => {
    const fixture = TestBed.createComponent(ChangedMark);
    fixture.componentRef.setInput('decorative', true);
    fixture.componentRef.setInput('tone', 'quiet');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('[role="img"]')).toBeNull();
    expect(host.querySelector('[aria-label]')).toBeNull();
    expect(host.classList.contains('quiet')).toBe(true);
    expect((await render()).classList.contains('quiet')).toBe(false);
  });
});
