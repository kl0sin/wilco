import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CreateProject, TemplateName, Visibility } from '@wilco/contracts';
import { CreateProjectForm, type ProjectErrors } from './create-project-form';

@Component({
  imports: [CreateProjectForm],
  template: `<app-create-project-form
    [busy]="busy()"
    [errors]="errors()"
    [(template)]="template"
    [(visibility)]="visibility"
    (submitted)="sent.push($event)"
  />`,
})
class Host {
  readonly busy = signal(false);
  readonly errors = signal<ProjectErrors>({});
  readonly template = signal<TemplateName>('software');
  readonly visibility = signal<Visibility>('organisation');
  readonly sent: CreateProject[] = [];
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const field = (name: string) =>
    el.querySelector<HTMLInputElement>(`input[name="${name}"]`) as HTMLInputElement;
  const type = async (name: string, value: string) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  };
  return { fixture, host: fixture.componentInstance, el, field, type, submit };
}

describe('CreateProjectForm', () => {
  it('sends the project as the contract reads it, from the template chosen', async () => {
    const { host, el, type, submit } = await render();
    el.querySelector<HTMLInputElement>('input[value="simple"]')?.click();
    await type('name', '  Fleet ');
    await type('description', 'Field crew app');
    await submit();
    expect([host.template(), host.sent]).toEqual([
      'simple',
      [
        {
          key: 'FLT',
          name: 'Fleet',
          template: 'simple',
          description: 'Field crew app',
          visibility: 'organisation',
        },
      ],
    ]);
  });
  it('sends nothing while busy, and nothing that does not fit', async () => {
    const { fixture, host, type, submit, field } = await render();
    await submit();
    expect([host.sent, field('name').getAttribute('aria-invalid')]).toEqual([[], 'true']);
    await type('name', 'Fleet');
    host.busy.set(true);
    await fixture.whenStable();
    await submit();
    expect(host.sent).toEqual([]);
  });
  it('shows the errors it is given next to their fields, until the field is edited, and moves to the first', async () => {
    const { fixture, host, field, type } = await render();
    await type('name', 'Fleet');
    host.errors.set({ key: 'This key is already used by another project.' });
    await fixture.whenStable();
    expect([field('key').getAttribute('aria-invalid'), document.activeElement]).toEqual([
      'true',
      field('key'),
    ]);
    await type('key', 'FLEET');
    expect(field('key').getAttribute('aria-invalid')).toBeNull();
  });
  it('refuses a description the database could not store, at its field', async () => {
    const { host, type, submit, field } = await render();
    await type('name', 'Fleet');
    await type('description', 'Field crew \u0000 app');
    await submit();
    expect([host.sent, field('description').getAttribute('aria-invalid')]).toEqual([[], 'true']);
  });
  it('asks who sees the project, everyone by default, and sends the choice', async () => {
    const { host, el, type, submit } = await render();
    const radios = () =>
      [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => [
        radio.value,
        radio.checked,
      ]);
    expect([...el.querySelectorAll('legend')].map((legend) => legend.textContent?.trim())).toEqual([
      'Template',
      'Who sees it',
    ]);
    expect(radios()).toEqual([
      ['software', true],
      ['simple', false],
      ['ideas', false],
      ['organisation', true],
      ['private', false],
    ]);
    el.querySelector<HTMLInputElement>('input[value="private"]')?.click();
    await type('name', 'Secret');
    await submit();
    expect([radios(), host.visibility(), host.sent]).toEqual([
      [
        ['software', true],
        ['simple', false],
        ['ideas', false],
        ['organisation', false],
        ['private', true],
      ],
      'private',
      [{ key: 'SCR', name: 'Secret', template: 'software', visibility: 'private' }],
    ]);
  });
  it('makes an Ideas board read by the organisation and changed by its members, never open to every Member', async () => {
    const { host, el, type, submit } = await render();
    const radios = () =>
      [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((radio) => [
        radio.value,
        radio.checked,
      ]);
    el.querySelector<HTMLInputElement>('input[value="ideas"]')?.click();
    await type('name', 'Ideas');
    await submit();
    expect([radios(), host.sent]).toEqual([
      [
        ['software', false],
        ['simple', false],
        ['ideas', true],
        ['organisation_read', true],
        ['private', false],
      ],
      [{ key: 'IDS', name: 'Ideas', template: 'ideas', visibility: 'organisation_read' }],
    ]);
    const label = el.querySelector(
      `#${el.querySelector('input[value="organisation_read"]')?.getAttribute('aria-labelledby')}`,
    );
    expect(label?.textContent?.trim()).toBe(
      'Everyone in the organisation reads it; its members change it',
    );
    // Back to a delivery template: open to the organisation again.
    el.querySelector<HTMLInputElement>('input[value="simple"]')?.click();
    await submit();
    expect([radios().slice(3), host.sent[1]?.visibility]).toEqual([
      [
        ['organisation', true],
        ['private', false],
      ],
      'organisation',
    ]);
  });
  it('keeps Private across a change to Ideas, and never sends an open board when the template is set from outside', async () => {
    const { fixture, host, el, type, submit } = await render();
    el.querySelector<HTMLInputElement>('input[value="private"]')?.click();
    el.querySelector<HTMLInputElement>('input[value="ideas"]')?.click();
    await type('name', 'Ideas');
    await submit();
    // Set from outside, past the tiles: the board still goes out read by the organisation, changed by its members.
    host.visibility.set('organisation');
    await fixture.whenStable();
    await submit();
    expect(host.sent.map((sent) => [sent.template, sent.visibility])).toEqual([
      ['ideas', 'private'],
      ['ideas', 'organisation_read'],
    ]);
  });
  it('sends an Ideas board read by the organisation when the template is set from outside', async () => {
    const { fixture, host, type, submit } = await render();
    host.template.set('ideas');
    await fixture.whenStable();
    await type('name', 'Ideas');
    await submit();
    expect(host.sent.map((sent) => [sent.template, sent.visibility])).toEqual([
      ['ideas', 'organisation_read'],
    ]);
  });
  it('explains Private', async () => {
    const { el } = await render();
    const said = (value: string) => {
      const radio = el.querySelector(`input[value="${value}"]`);
      const describedBy = radio?.getAttribute('aria-describedby') ?? '';
      return [
        el.querySelector(`#${radio?.getAttribute('aria-labelledby')}`)?.textContent?.trim(),
        el.querySelector(`#${describedBy}`)?.textContent?.trim(),
      ];
    };
    expect([said('organisation'), said('private')]).toEqual([
      ['Everyone in the organisation', 'Everyone who signs in can see it and add issues.'],
      ['Private', 'Visible to its members and to organisation Owners and Admins.'],
    ]);
  });
});
