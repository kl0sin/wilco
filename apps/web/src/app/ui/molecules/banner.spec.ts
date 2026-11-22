import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Banner } from './banner';

@Component({
  imports: [Banner],
  template: `
    <app-banner [icon]="'archive'">
      <ng-container i18n>Fleet is archived. It is read-only.</ng-container>
      @if (action()) {
        <a action href="/projects/FLT/settings" i18n>Unarchive in settings</a>
      }
    </app-banner>
  `,
})
class Host {
  readonly action = signal(true);
}

describe('Banner', () => {
  it('says its sentence politely, with its icon hidden and its action after the words', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const status = el.querySelector('[role="status"]');
    expect(status?.querySelector('.words')?.textContent?.trim()).toBe(
      'Fleet is archived. It is read-only.',
    );
    expect(status?.querySelector('app-icon')?.getAttribute('aria-hidden')).toBe('true');
    const parts = [...(status?.children ?? [])].map((node) => node.tagName.toLowerCase());
    expect(parts).toEqual(['app-icon', 'p', 'a']);
  });

  it('is the sentence alone without an action', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.action.set(false);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="status"] a')).toBeNull();
  });
});
