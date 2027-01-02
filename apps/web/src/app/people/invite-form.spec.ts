import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { CreateInvitation, OrganisationRole } from '@wilco/contracts';
import { InviteForm } from './invite-form';

@Component({
  imports: [InviteForm],
  template: `
    <app-invite-form
      [roles]="roles()"
      [refusal]="refusal()"
      [busy]="busy()"
      [mail]="mail()"
      (invite)="sent.push($event)"
      (dismiss)="dismissed = dismissed + 1"
    />
    <app-invite-form [roles]="roles()" />
  `,
})
class Host {
  readonly roles = signal<readonly OrganisationRole[]>(['Member', 'Admin']);
  readonly refusal = signal<string | null>(null);
  readonly busy = signal(false);
  readonly mail = signal(false);
  readonly sent: CreateInvitation[] = [];
  dismissed = 0;
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [first] = el.querySelectorAll('app-invite-form');
  const field = first?.querySelector<HTMLInputElement>('input[type="email"]');
  const write = async (text: string) => {
    if (field) field.value = text;
    field?.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  };
  const submit = async () => {
    first
      ?.querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
  };
  return { fixture, host: fixture.componentInstance, el, first, field, write, submit };
}

describe('InviteForm', () => {
  it('names its address field and its role, and says what happens next', async () => {
    const { el, first, field } = await render();
    expect(first?.querySelector('form')?.getAttribute('aria-label')).toBe('Invite someone');
    expect(document.getElementById(field?.id ?? '')).toBe(field);
    expect(el.querySelector(`label[for="${field?.id}"]`)?.textContent?.trim()).toBe(
      'Google address',
    );
    // Two lines on one page keep their own ids.
    const ids = [...el.querySelectorAll('input[type="email"]')].map((input) => input.id);
    expect(new Set(ids).size).toBe(2);
    expect(first?.textContent?.replace(/\s+/g, ' ')).toContain(
      'They sign in with Google on this address and join with this role. wilco sends no email: tell them yourself.',
    );
    expect(field?.getAttribute('aria-invalid')).toBeNull();
  });

  // Email sign-in design, "Invitations": wilco mails it, and any address will do.
  it('says that wilco mails the invitation where it does', async () => {
    const { fixture, host, first, field, submit } = await render();
    host.mail.set(true);
    await fixture.whenStable();
    expect(first?.querySelector('label')?.textContent?.trim()).toBe('Email');
    expect(field?.placeholder).toBe('name@example.com');
    const text = () => first?.textContent?.replace(/\s+/g, ' ');
    expect(text()).toContain('wilco emails them an invitation. They join with this role.');
    expect(text()).not.toContain('Google');
    await submit();
    expect(text()).toContain('Enter an address such as name@example.com.');
  });

  it('sends the trimmed address and the role, Member unless chosen', async () => {
    const { host, write, submit } = await render();
    await write('  Maja.W@gmail.com ');
    await submit();
    expect(host.sent).toEqual([{ email: 'Maja.W@gmail.com', role: 'Member' }]);
  });

  it('says an address that is not one under the field and sends nothing', async () => {
    const { host, first, field, write, submit } = await render();
    for (const text of ['', 'maja', 'maja w@gmail.com']) {
      await write(text);
      await submit();
      expect(first?.querySelector('.wl-error')?.textContent?.trim()).toBe(
        'Enter an address such as name@gmail.com.',
      );
      expect(field?.getAttribute('aria-invalid')).toBe('true');
    }
    expect(host.sent).toEqual([]);
  });

  it('shows the refusal it is given and keeps what was typed', async () => {
    const { fixture, host, first, field, write } = await render();
    await write('tom.r@gmail.com');
    host.refusal.set('tom.r@gmail.com is already invited.');
    await fixture.whenStable();
    expect(first?.querySelector('.wl-error')?.textContent?.trim()).toBe(
      'tom.r@gmail.com is already invited.',
    );
    expect(field?.value).toBe('tom.r@gmail.com');
    expect(field?.getAttribute('aria-describedby')).toBe(
      first?.querySelector('.wl-error')?.id ?? 'none',
    );
  });

  it('sends nothing while busy', async () => {
    const { fixture, host, write, submit } = await render();
    host.busy.set(true);
    await fixture.whenStable();
    await write('maja.w@gmail.com');
    await submit();
    expect(host.sent).toEqual([]);
  });

  it('asks to close on Cancel and on Escape', async () => {
    const { fixture, host, first, field } = await render();
    [...(first?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.trim() === 'Cancel')
      ?.click();
    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(host.dismissed).toBe(2);
  });
});
