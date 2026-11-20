import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PageHeader } from './page-header';

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header [heading]="heading()" [lead]="lead()">
      <a crumb href="/" i18n>All projects</a>
      <a actions href="/projects/new" i18n>New project</a>
    </app-page-header>
  `,
})
class WithInputs {
  readonly heading = signal('Projects');
  readonly lead = signal<string | undefined>('Pick a project to open its issues.');
}

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header>
      <h1 heading i18n>Sign-in loop on tablets</h1>
      <div lead role="status" i18n>The API and the database are ready.</div>
    </app-page-header>
  `,
})
class WithSlots {}

@Component({
  imports: [PageHeader],
  template: `<app-page-header />`,
})
class WithoutHeading {}

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header heading="Projects" i18n-heading>
      <h1 heading i18n>Projects</h1>
    </app-page-header>
  `,
})
class WithBoth {}

async function render<T>(type: new () => T) {
  const fixture = TestBed.createComponent(type);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const texts = (el: HTMLElement, selector: string) =>
  [...el.querySelectorAll(selector)].map((node) => node.textContent?.trim());

describe('PageHeader', () => {
  it('is the page’s one h1, with its lead, the crumb above and the actions after the heading', async () => {
    const { el } = await render(WithInputs);
    expect(texts(el, 'h1')).toEqual(['Projects']);
    expect(texts(el, 'p')).toEqual(['Pick a project to open its issues.']);
    const order = [...el.querySelectorAll('a, h1, p')].map((node) => node.textContent?.trim());
    expect(order).toEqual([
      'All projects',
      'Projects',
      'Pick a project to open its issues.',
      'New project',
    ]);
  });

  it('leaves the lead out when there is none', async () => {
    const { fixture, el } = await render(WithInputs);
    fixture.componentInstance.lead.set(undefined);
    await fixture.whenStable();
    expect([texts(el, 'h1'), texts(el, 'p')]).toEqual([['Projects'], []]);
  });

  it('takes a heading and a lead of the page’s own (an editable title, a live sentence)', async () => {
    const { el } = await render(WithSlots);
    expect(texts(el, 'h1')).toEqual(['Sign-in loop on tablets']);
    expect(texts(el, '[role="status"]')).toEqual(['The API and the database are ready.']);
  });

  it('refuses a header without a heading', async () => {
    await expect(render(WithoutHeading)).rejects.toThrow(/exactly one heading/);
  });

  it('refuses a header with two headings', async () => {
    await expect(render(WithBoth)).rejects.toThrow(/exactly one heading/);
  });
});
