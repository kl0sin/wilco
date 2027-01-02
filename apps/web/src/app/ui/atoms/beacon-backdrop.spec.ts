import { Dialog } from '@angular/cdk/dialog';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BeaconBackdrop } from './beacon-backdrop';

@Component({ template: `<p></p>` })
class Over {}

describe('BeaconBackdrop', () => {
  it('rests its loops while a dialog is open over the page, and goes on when it closes', async () => {
    const fixture = TestBed.createComponent(BeaconBackdrop);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    const ref = TestBed.inject(Dialog).open(Over);
    await fixture.whenStable();
    const resting = el.classList.contains('resting');
    ref.close();
    await fixture.whenStable();
    expect([resting, el.classList.contains('resting')]).toEqual([true, false]);
  });

  it('draws the rings, six pulses and five orbiting faces, all hidden from screen readers', async () => {
    const fixture = TestBed.createComponent(BeaconBackdrop);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect([
      el.querySelectorAll('circle.ring').length,
      el.querySelectorAll('circle.pulse').length,
      el.querySelectorAll('app-face').length,
    ]).toEqual([4, 6, 5]);
    // Decoration only: no face is an image with a name.
    expect(el.querySelectorAll('[role="img"], [aria-label]').length).toBe(0);
    // The four drawings of the mockup's people and the rule face, as in signin-light.html.
    expect(
      [...el.querySelectorAll('app-face [data-face]')].map((face) =>
        face.getAttribute('data-face'),
      ),
    ).toEqual(['1', '2', '3', '4', 'rule']);
  });

  it('as sign-in draws no arrival; with one, one ring and the assistant on the orbit; quiet, no pulses', async () => {
    const fixture = TestBed.createComponent(BeaconBackdrop);
    const el = fixture.nativeElement as HTMLElement;
    const count = () => [
      el.querySelectorAll('circle.pulse').length,
      el.querySelectorAll('circle.arrive').length,
      el.querySelectorAll('[data-orbit="bot"] .bot app-icon').length,
      el.querySelectorAll('app-face').length,
    ];
    await fixture.whenStable();
    expect(count()).toEqual([6, 0, 0, 5]);
    fixture.componentRef.setInput('arrival', 'desktop');
    await fixture.whenStable();
    expect(count()).toEqual([6, 1, 1, 5]);
    fixture.componentRef.setInput('arrival', null);
    // A sign-in link on its way: the ring alone.
    fixture.componentRef.setInput('ring', true);
    await fixture.whenStable();
    expect(count()).toEqual([6, 1, 0, 5]);
    fixture.componentRef.setInput('ring', false);
    fixture.componentRef.setInput('quiet', true);
    await fixture.whenStable();
    expect(count()).toEqual([0, 0, 0, 5]);
    expect(el.querySelectorAll('circle.ring')).toHaveLength(4);
  });

  it('as an empty state’s stage: centred, without people when asked, one still ring when lone', async () => {
    const fixture = TestBed.createComponent(BeaconBackdrop);
    const el = fixture.nativeElement as HTMLElement;
    const count = () => [
      el.classList.contains('centred'),
      el.querySelectorAll('circle.ring').length,
      el.querySelectorAll('circle.pulse').length,
      el.querySelectorAll('app-face').length,
    ];
    fixture.componentRef.setInput('centred', true);
    await fixture.whenStable();
    expect(count()).toEqual([true, 4, 6, 5]);
    fixture.componentRef.setInput('faces', false);
    await fixture.whenStable();
    expect(count()).toEqual([true, 4, 6, 0]);
    fixture.componentRef.setInput('faces', true);
    fixture.componentRef.setInput('quiet', true);
    fixture.componentRef.setInput('lone', true);
    await fixture.whenStable();
    expect(count()).toEqual([true, 1, 0, 0]);
  });
});
