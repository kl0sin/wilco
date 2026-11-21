import { TestBed } from '@angular/core/testing';
import { KeyPreview } from './key-preview';

async function render(key: string) {
  const fixture = TestBed.createComponent(KeyPreview);
  fixture.componentRef.setInput('key', key);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const region = el.querySelector('[aria-live="polite"]');
  return {
    fixture,
    region,
    text: () => region?.textContent?.replace(/\s+/g, ' ').trim(),
    keys: () => el.querySelectorAll('app-issue-key').length,
  };
}

describe('KeyPreview', () => {
  it('says what the first three issues will be called, whole, in a polite region', async () => {
    const { region, text, keys } = await render('FLT');
    expect([text(), keys(), region?.getAttribute('aria-atomic')]).toEqual([
      'Your issues will be called FLT-1 FLT-2 FLT-3 …',
      3,
      'true',
    ]);
  });
  it.each(['', 'F', 'flt', '1FL', 'FLEETOPS100'])(
    'says nothing for %j, which is not a key',
    async (key) => {
      const { text, keys } = await render(key);
      // Nothing to say yet, so the region says nothing: never the unfinished "Your issues will be called".
      expect([text(), keys()]).toEqual(['', 0]);
    },
  );
  it('falls silent when the key stops being one, in the same region', async () => {
    const { fixture, region, text } = await render('FLT');
    fixture.componentRef.setInput('key', 'F');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([el.querySelector('[aria-live="polite"]') === region, text()]).toEqual([true, '']);
  });
  it('keeps the same region when the key changes, so the change is heard', async () => {
    const { fixture, region, text } = await render('F');
    fixture.componentRef.setInput('key', 'FLEETOPS10');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([el.querySelector('[aria-live="polite"]') === region, text()]).toEqual([
      true,
      'Your issues will be called FLEETOPS10-1 FLEETOPS10-2 FLEETOPS10-3 …',
    ]);
  });
});
