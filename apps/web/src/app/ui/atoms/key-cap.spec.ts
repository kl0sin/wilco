import { TestBed } from '@angular/core/testing';
import { KeyCap } from './key-cap';

describe('KeyCap', () => {
  it('draws the key a shortcut answers to, hidden from the name of the control it sits in', async () => {
    const fixture = TestBed.createComponent(KeyCap);
    fixture.componentRef.setInput('key', 'J');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const kbd = host.querySelector('kbd');
    expect([kbd?.textContent, host.getAttribute('aria-hidden')]).toEqual(['J', 'true']);
  });

  it('draws the glyph alone, without its ring or fill, when it stands inside a control (bare)', async () => {
    const fixture = TestBed.createComponent(KeyCap);
    fixture.componentRef.setInput('key', 'U');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const kbd = () => getComputedStyle(host.querySelector('kbd')!);
    const ringed = kbd().boxShadow;
    host.setAttribute('bare', '');
    // No fill: the same transparent background as its host, which draws none.
    expect([ringed === 'none', kbd().boxShadow, kbd().backgroundColor]).toEqual([
      false,
      'none',
      getComputedStyle(host).backgroundColor,
    ]);
  });
});
