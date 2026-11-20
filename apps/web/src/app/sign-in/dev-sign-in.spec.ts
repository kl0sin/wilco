import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DevSignIn } from './dev-sign-in';

@Component({
  imports: [DevSignIn],
  template: `
    <app-dev-sign-in [busy]="busy()" [waiting]="waiting()" (submitted)="sent.push($event)" />
    <app-dev-sign-in />
  `,
})
class Host {
  readonly busy = signal(false);
  readonly waiting = signal(false);
  readonly sent: { email: string; name: string }[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [form, other] = [...el.querySelectorAll('form')];
  const button = form?.querySelector('button') as HTMLButtonElement;
  const fill = (name: string, value: string) => {
    const input = form?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (!input) throw new Error(`no field ${name}`);
    input.value = value;
  };
  return { fixture, host: fixture.componentInstance, form, other, button, fill };
}

describe('DevSignIn', () => {
  it('is a form named by its heading, marked development only, with two labelled fields', async () => {
    const { form } = await render();
    const heading = document.getElementById(form?.getAttribute('aria-labelledby') ?? '');
    expect([heading?.tagName, heading?.textContent?.trim()]).toEqual(['H2', 'Development sign-in']);
    expect(form?.querySelector('app-chip')?.textContent?.trim()).toBe('Development only');
    expect(
      [...(form?.querySelectorAll('label') ?? [])].map((label) => [
        label.textContent?.trim(),
        (label.control as HTMLInputElement | null)?.name,
      ]),
    ).toEqual([
      ['Email', 'email'],
      ['Name', 'name'],
    ]);
  });
  it('sends what was typed when submitted', async () => {
    const { form, host, fill } = await render();
    fill('email', 'anna@example.com');
    fill('name', 'Anna K.');
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(host.sent).toEqual([{ email: 'anna@example.com', name: 'Anna K.' }]);
  });
  it('keeps the page where it is on submit', async () => {
    const { form } = await render();
    const submit = new Event('submit', { cancelable: true });
    form?.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
  });
  it('sends nothing while busy, and its button says so; waits disabled while another way in is busy', async () => {
    const { fixture, form, host, button } = await render();
    host.busy.set(true);
    await fixture.whenStable();
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    expect([host.sent, button.getAttribute('aria-busy'), button.disabled]).toEqual([
      [],
      'true',
      false,
    ]);
    host.busy.set(false);
    host.waiting.set(true);
    await fixture.whenStable();
    expect([button.hasAttribute('aria-busy'), button.disabled]).toEqual([false, true]);
  });
  it('asks for what is missing in its own words, not the browser’s, and sends nothing', async () => {
    const { fixture, form, host, fill } = await render();
    expect(form?.noValidate).toBe(true);
    fill('email', '  ');
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    const errors = () =>
      [...(form?.querySelectorAll('.wl-error') ?? [])].map((line) => line.textContent?.trim());
    const email = form?.querySelector('input[name="email"]');
    expect([host.sent, errors(), document.activeElement === email]).toEqual([
      [],
      ['Enter your email address.', 'Enter the name to show.'],
      true,
    ]);
    // An error goes as soon as its field is edited.
    email?.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(errors()).toEqual(['Enter the name to show.']);
    fill('email', 'anna@example.com');
    fill('name', 'Anna K.');
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect([host.sent, errors()]).toEqual([[{ email: 'anna@example.com', name: 'Anna K.' }], []]);
  });
  it('gives two forms on one page their own heading ids', async () => {
    const { form, other } = await render();
    expect(form?.getAttribute('aria-labelledby')).not.toBe(other?.getAttribute('aria-labelledby'));
  });
});
