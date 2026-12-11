import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { PersonProject, UserListItem } from '@wilco/contracts';
import { PersonProjects, type ProjectsLoader } from './person-projects';
import { ANNA_ROW, TOM_ROW } from './testing';

const MANY: PersonProject[] = [
  { key: 'YRD', name: 'Yard checks', role: 'Member' },
  { key: 'DSP', name: 'Dispatch', role: 'Viewer' },
  { key: 'DPF', name: 'Depot floor', role: 'Admin' },
  ...['North', 'Harbour', 'Bridge'].flatMap((place) =>
    ['depot', 'yard'].map((work): PersonProject => ({
      key: `${place.slice(0, 2)}${work.slice(0, 1)}`.toUpperCase(),
      name: `${place} ${work}`,
      role: 'Viewer',
    })),
  ),
];

@Component({
  imports: [PersonProjects],
  template: `<app-person-projects [person]="person()" [load]="load" />`,
})
class Host {
  readonly person = signal<UserListItem>({
    ...TOM_ROW,
    projects: ['YRD', 'DSP', 'DPF'],
    moreProjects: true,
  });
  answer: readonly PersonProject[] | null = MANY;
  readonly asked: string[] = [];
  readonly load: ProjectsLoader = (id) => {
    this.asked.push(id);
    return Promise.resolve(this.answer);
  };
}

async function render(change?: (host: Host) => void) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  change?.(fixture.componentInstance);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
  };
  const button = () => el.querySelector<HTMLButtonElement>('button.open');
  const panel = () => document.querySelector<HTMLElement>('.cdk-overlay-container [role="dialog"]');
  return { fixture, el, settle, button, panel };
}

describe('PersonProjects', () => {
  it('shows up to three tiles and "and more", named by the keys and the words, and lists every project with the role there when opened', async () => {
    const { fixture, el, settle, button, panel } = await render();
    expect(button()?.getAttribute('aria-label')).toBe('Projects of Tom R.: YRD, DSP, DPF and more');
    expect(button()?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(el.querySelectorAll('button.open app-project-tile')).toHaveLength(3);
    expect(button()?.textContent).toContain('and more');
    expect(button()?.textContent).not.toMatch(/\d/);
    button()?.click();
    await settle();
    expect(fixture.componentInstance.asked).toEqual([TOM_ROW.id]);
    expect(button()?.getAttribute('aria-expanded')).toBe('true');
    expect(panel()?.getAttribute('aria-label')).toBe('Projects of Tom R.');
    const rows = () =>
      [...(panel()?.querySelectorAll('li a') ?? [])].map((row) =>
        row.textContent?.replace(/\s+/g, ' ').trim(),
      );
    expect(rows().slice(0, 3)).toEqual([
      'YRD Yard checks YRD Member',
      'DSP Dispatch DSP Viewer',
      'DPF Depot floor DPF Admin',
    ]);
    expect(panel()?.querySelector('li a')?.getAttribute('href')).toBe('/projects/YRD');
    // Past eight projects the list can be searched; the search has the focus.
    const find = panel()?.querySelector<HTMLInputElement>('app-search-field input');
    expect(find?.getAttribute('aria-label')).toBe('Find a project');
    expect(document.activeElement).toBe(find);
    find!.value = 'harb';
    find!.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toEqual(['HAD Harbour depot HAD Viewer', 'HAY Harbour yard HAY Viewer']);
    find!.value = 'xyz';
    find!.dispatchEvent(new Event('input'));
    await settle();
    expect(panel()?.textContent).toContain('No project matches');
    // Escape closes it, and the button has the focus again.
    find!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('has no search for a short list, and the panel takes the focus', async () => {
    const { settle, button, panel } = await render((host) => {
      host.answer = MANY.slice(0, 3);
      host.person.update((person) => ({ ...person, moreProjects: false }));
    });
    expect(button()?.getAttribute('aria-label')).toBe('Projects of Tom R.: YRD, DSP, DPF');
    button()?.click();
    await settle();
    expect(panel()?.querySelector('app-search-field')).toBeNull();
    expect(document.activeElement).toBe(panel());
  });

  it('reads "Every project" for an Owner or Admin of the organisation, says why, and asks for nothing', async () => {
    const { fixture, settle, button, panel } = await render((host) =>
      host.person.set({ ...ANNA_ROW, projects: ['DSP'], moreProjects: false }),
    );
    expect(button()?.textContent?.trim()).toBe('Every project');
    expect(button()?.getAttribute('aria-label')).toBe('Projects of Anna K.: Every project');
    button()?.click();
    await settle();
    expect(panel()?.textContent).toContain(
      'An Owner of the organisation is Admin in every project.',
    );
    expect(panel()?.querySelector('li')).toBeNull();
    expect(fixture.componentInstance.asked).toEqual([]);
  });

  it('reads "No projects" for someone in none, with nothing to open', async () => {
    const { el, button } = await render((host) =>
      host.person.set({ ...TOM_ROW, projects: [], moreProjects: false }),
    );
    expect(button()).toBeNull();
    expect(el.textContent?.trim()).toBe('No projects');
  });

  it('says when the list could not be read, and asks again on Try again', async () => {
    const { fixture, settle, button, panel } = await render((host) => (host.answer = null));
    button()?.click();
    await settle();
    expect(panel()?.textContent).toContain('The projects could not be loaded.');
    fixture.componentInstance.answer = MANY.slice(0, 2);
    [...(panel()?.querySelectorAll('button') ?? [])]
      .find((each) => each.textContent?.trim() === 'Try again')
      ?.click();
    await settle();
    expect(fixture.componentInstance.asked).toHaveLength(2);
    expect(panel()?.querySelectorAll('li')).toHaveLength(2);
  });
});
