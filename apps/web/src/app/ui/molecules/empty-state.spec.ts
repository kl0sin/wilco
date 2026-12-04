import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EmptyState, type EmptyScene } from './empty-state';

@Component({
  imports: [EmptyState],
  template: `
    <app-empty-state
      heading="Start with your first project"
      i18n-heading
      lead="A project holds the issues of one team."
      i18n-lead
    >
      @if (mayCreate()) {
        <a href="/projects/new" i18n>New project</a>
      }
    </app-empty-state>
  `,
})
class Host {
  readonly mayCreate = signal(true);
}

describe('EmptyState', () => {
  it('names what is empty in an h2 under the page’s h1, says what to do, and holds the action', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      el.querySelector('h1'),
      el.querySelector('h2')?.textContent?.trim(),
      el.querySelector('p')?.textContent?.trim(),
      el.querySelector('a')?.textContent?.trim(),
      el.querySelector('app-mark')?.getAttribute('aria-hidden'),
    ]).toEqual([
      null,
      'Start with your first project',
      'A project holds the issues of one team.',
      'New project',
      'true',
    ]);
    fixture.componentInstance.mayCreate.set(false);
    await fixture.whenStable();
    expect([el.querySelector('h2')?.textContent?.trim(), el.querySelector('a')]).toEqual([
      'Start with your first project',
      null,
    ]);
  });

  it('says one sentence, without a heading, when none is given', async () => {
    @Component({
      imports: [EmptyState],
      template: `<app-empty-state lead="Nothing matches these filters." i18n-lead
        ><button type="button" i18n>Clear filters</button></app-empty-state
      >`,
    })
    class Plain {}
    const fixture = TestBed.createComponent(Plain);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([
      el.querySelector('h2'),
      el.querySelector('p')?.textContent?.trim(),
      el.querySelector('p')?.classList.contains('alone'),
      el.querySelector('button')?.textContent?.trim(),
    ]).toEqual([null, 'Nothing matches these filters.', true, 'Clear filters']);
  });

  it('stands on a stage with fill, the backdrop behind it by scene, hidden, and no frame', async () => {
    @Component({
      imports: [EmptyState],
      template: `<app-empty-state
        [fill]="fill()"
        [scene]="scene()"
        [faces]="faces()"
        lead="Nothing yet."
        i18n-lead
        ><button type="button" i18n>Go</button
        ><a ways href="/connect" i18n>Connect</a></app-empty-state
      >`,
    })
    class Staged {
      readonly fill = signal(true);
      readonly scene = signal<EmptyScene>('first');
      readonly faces = signal(true);
    }
    const fixture = TestBed.createComponent(Staged);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const part = el.querySelector('app-empty-state') as HTMLElement;
    const drawn = () => {
      const backdrop = part.querySelector('app-beacon-backdrop');
      return [
        part.hasAttribute('data-fill'),
        backdrop?.getAttribute('aria-hidden') ?? null,
        part.querySelectorAll('circle.ring').length,
        part.querySelectorAll('circle.pulse').length,
        part.querySelectorAll('app-face').length,
      ];
    };
    expect(drawn()).toEqual([true, 'true', 4, 6, 5]);
    // The quieter ways stand under the action, in their own place.
    expect(part.querySelector('.ways a')?.textContent).toBe('Connect');
    expect(part.querySelector('.action button')?.textContent).toBe('Go');
    // No frame: the block draws no ring around itself.
    expect(getComputedStyle(part.querySelector('.block') as HTMLElement).boxShadow).not.toContain(
      'inset',
    );
    fixture.componentInstance.scene.set('calm');
    await fixture.whenStable();
    expect(drawn()).toEqual([true, 'true', 4, 0, 5]);
    fixture.componentInstance.faces.set(false);
    await fixture.whenStable();
    expect(drawn()).toEqual([true, 'true', 4, 0, 0]);
    fixture.componentInstance.scene.set('quiet');
    await fixture.whenStable();
    expect(drawn()).toEqual([true, 'true', 1, 0, 0]);
    fixture.componentInstance.scene.set('none');
    fixture.componentInstance.fill.set(false);
    await fixture.whenStable();
    expect(drawn()).toEqual([false, null, 0, 0, 0]);
  });
});
