import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { CreateToken } from '@wilco/contracts';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { FLT, OPS } from './testing';
import { TokenForm, type TokenErrors } from './token-form';
import type { TokenProject } from './tokens.store';

const PROJECTS: TokenProject[] = [FLT, OPS].map(({ id, key, name }) => ({ id, key, name }));

@Component({
  imports: [TokenForm],
  template: `
    <app-token-form
      [projects]="projects()"
      [busy]="busy()"
      [errors]="errors()"
      [defaultName]="defaultName"
      (submitted)="sent.push($event)"
      (cancelled)="cancelled = cancelled + 1"
    />
  `,
})
class Host {
  readonly projects = signal<TokenProject[]>(PROJECTS);
  readonly busy = signal(false);
  readonly errors = signal<TokenErrors>({});
  readonly defaultName = 'Claude Code on 20 Nov';
  readonly sent: CreateToken[] = [];
  cancelled = 0;
}

async function render(projects: TokenProject[] = PROJECTS) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.projects.set(projects);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const host = fixture.componentInstance;
  const settle = () => fixture.whenStable();
  const form = el.querySelector('form') as HTMLFormElement;
  const name = el.querySelector<HTMLInputElement>('input[name="name"]') as HTMLInputElement;
  const radio = (label: string) =>
    [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find((input) =>
      [
        input.labels?.[0]?.textContent,
        document.getElementById(input.getAttribute('aria-labelledby') ?? '')?.textContent,
      ].some((text) => text?.trim() === label),
    );
  const boxes = () => [...el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const type = async (value: string) => {
    name.value = value;
    name.dispatchEvent(new Event('input'));
    await settle();
  };
  const choose = async (input: HTMLInputElement | undefined) => {
    input?.click();
    await settle();
  };
  const submit = async () => {
    form.requestSubmit();
    await settle();
  };
  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  return { fixture, el, host, settle, form, name, radio, boxes, type, choose, submit, text };
}

describe('TokenForm', () => {
  it('is a form named "Create a token" that starts read and change, for all projects, for 90 days', async () => {
    const { el, form, radio, boxes } = await render();
    expect(
      document.getElementById(form.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
    ).toBe('Create a token');
    expect(radio('Read and change issues')?.checked).toBe(true);
    expect(radio('All projects I can see')?.checked).toBe(true);
    expect(boxes()).toEqual([]);
    expect(el.querySelector('app-select button')?.textContent?.trim()).toBe('In 90 days');
  });

  it('offers the four expiry choices', async () => {
    const { el, settle } = await render();
    (el.querySelector('app-select button') as HTMLButtonElement).click();
    await settle();
    expect(
      [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent?.trim()),
    ).toEqual(['In 7 days', 'In 30 days', 'In 90 days', 'In 365 days']);
    (document.querySelectorAll<HTMLElement>('[role="option"]')[0] as HTMLElement).click();
    await settle();
    expect(el.querySelector('app-select button')?.textContent?.trim()).toBe('In 7 days');
  });

  it('sends what was chosen, the name trimmed', async () => {
    const { host, type, choose, radio, boxes, submit } = await render();
    await type('  Codex, Fleet only  ');
    await choose(radio('Read issues'));
    await choose(radio('Only these'));
    await choose(boxes()[0]);
    await submit();
    expect(host.sent).toEqual([
      { name: 'Codex, Fleet only', scope: 'issues:read', projectIds: [FLT.id], expiresInDays: 90 },
    ]);
  });

  it('sends no project limit for all projects', async () => {
    const { host, type, submit } = await render();
    await type('Claude Code on laptop');
    await submit();
    expect(host.sent).toEqual([
      { name: 'Claude Code on laptop', scope: 'issues:write', expiresInDays: 90 },
    ]);
  });

  it('names a token left without a name after its assistant and the day, and says so beforehand', async () => {
    const { host, name, type, submit, text } = await render();
    expect(name.placeholder).toBe('Claude Code on 20 Nov');
    expect(text()).toContain('Optional. Left empty, it is called “Claude Code on 20 Nov”.');
    await type('   ');
    await submit();
    expect(host.sent).toEqual([
      { name: 'Claude Code on 20 Nov', scope: 'issues:write', expiresInDays: 90 },
    ]);
  });

  it('asks for a project when "Only these" has none, and says so to a screen reader', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { host, type, choose, radio, boxes, submit, text, fixture } = await render();
    await type('Fleet only');
    await choose(radio('Only these'));
    await submit();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS + 50);
    fixture.detectChanges();
    expect(host.sent).toEqual([]);
    expect(text()).toContain('Choose at least one project.');
    expect(document.activeElement).toBe(boxes()[0]);
    expect(document.getElementById('wl-announcer')?.textContent).toBe(
      'Choose at least one project.',
    );
    // The group stays described by it, so coming back to it says it again.
    const group = boxes()[0]?.closest('fieldset');
    expect(group?.querySelector('legend')?.textContent?.trim()).toBe('Projects');
    expect(
      document.getElementById(group?.getAttribute('aria-describedby') ?? '')?.textContent?.trim(),
    ).toBe('Choose at least one project.');
    // The system's radio and the shared selection tile, not a copy of them.
    expect(radio('Only these')?.classList.contains('wl-radio')).toBe(true);
    expect(boxes()[0]?.closest('label')?.classList.contains('wl-choice-tile')).toBe(true);
  });

  it('says when the person sees no project and offers only All projects', async () => {
    const { radio, text } = await render([]);
    expect(radio('Only these')).toBeUndefined();
    expect(radio('All projects I can see')?.checked).toBe(true);
    expect(text()).toContain('You cannot see any projects yet.');
  });

  it('refuses a name with a NUL or a lone surrogate before sending', async () => {
    const { host, type, submit, text } = await render();
    await type('Codex\u0000');
    await submit();
    await type('Codex \uD800');
    await submit();
    expect(host.sent).toEqual([]);
    expect(text()).toContain('The name has a character that cannot be kept. Remove it.');
  });

  it('shows server field errors and focuses the first', async () => {
    const { fixture, host, name, type, settle, text } = await render();
    await type('Fleet only');
    host.errors.set({ projectIds: 'One of these projects is no longer available. Choose again.' });
    await settle();
    expect(text()).toContain('One of these projects is no longer available. Choose again.');
    // The error opened Only these, so the person chooses again from the list.
    expect(document.activeElement?.getAttribute('type')).toBe('checkbox');
    host.errors.set({ name: 'Give the token a name.' });
    await settle();
    fixture.detectChanges();
    expect(document.activeElement).toBe(name);
  });

  it('swallows a second submit while busy, and cannot be cancelled then', async () => {
    const { el, host, type, submit, settle } = await render();
    await type('Claude Code on laptop');
    host.busy.set(true);
    await settle();
    await submit();
    expect(host.sent).toEqual([]);
    const cancel = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Cancel',
    );
    expect(cancel?.disabled).toBe(true);
    const create = [...el.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Create token',
    );
    expect(create?.getAttribute('aria-busy')).toBe('true');
  });

  it('cancels', async () => {
    const { el, host, settle } = await render();
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cancel')?.click();
    await settle();
    expect(host.cancelled).toBe(1);
  });
});
