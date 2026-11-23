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
});
