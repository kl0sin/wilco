import {
  DestroyRef,
  EnvironmentInjector,
  createEnvironmentInjector,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { CommandRegistry, type PageCommands } from './command-registry';

/** A page's lifetime: an injector whose `DestroyRef` ends when the page is destroyed. */
function page() {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  return { destroyRef: runInInjectionContext(injector, () => inject(DestroyRef)), injector };
}
const commands = (label: string) =>
  signal<PageCommands>({
    verbs: [{ id: 'new-issue', label, synonyms: ['create'], icon: 'plus' }],
  });

describe('CommandRegistry', () => {
  it('holds nothing before a page provides its commands', () => {
    expect(TestBed.inject(CommandRegistry).page()).toBeNull();
  });

  it("holds the page's commands while it is shown, live, and nothing once it is destroyed", () => {
    const registry = TestBed.inject(CommandRegistry);
    const board = page();
    const offered = commands('New issue');
    registry.provide(offered, board.destroyRef);
    expect(registry.page()).toBe(offered);
    offered.set({ verbs: [] });
    expect(registry.page()?.()).toEqual({ verbs: [] });
    board.injector.destroy();
    expect(registry.page()).toBeNull();
  });

  it('keeps the newer page when the older one is destroyed after the newer one provided', () => {
    const registry = TestBed.inject(CommandRegistry);
    const board = page();
    const backlog = page();
    registry.provide(commands('New issue'), board.destroyRef);
    const newer = commands('New issue');
    registry.provide(newer, backlog.destroyRef);
    board.injector.destroy();
    expect(registry.page()).toBe(newer);
    backlog.injector.destroy();
    expect(registry.page()).toBeNull();
  });

  describe('newIssueRequest', () => {
    /** A router with the pages the request travels between, and a Settings page whose guard says no. */
    function routed() {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: 'projects/DSP', children: [] },
            { path: 'projects/DSP/members', children: [] },
            { path: 'projects/DSP/settings', canActivate: [() => false], children: [] },
          ]),
        ],
      });
      return { registry: TestBed.inject(CommandRegistry), router: TestBed.inject(Router) };
    }
    const asked = { projectKey: 'DSP', title: 'Gate log' };

    it('survives the navigation that carries it, so the Issues page can take it once loaded', async () => {
      const { registry, router } = routed();
      registry.newIssueRequest.set(asked);
      expect(await router.navigateByUrl('/projects/DSP')).toBe(true);
      expect(registry.newIssueRequest()).toEqual(asked);
    });

    it('is cleared when a later navigation starts', async () => {
      const { registry, router } = routed();
      registry.newIssueRequest.set(asked);
      await router.navigateByUrl('/projects/DSP');
      await router.navigateByUrl('/projects/DSP/members');
      expect(registry.newIssueRequest()).toBeNull();
    });

    it('is cleared when its navigation is cancelled', async () => {
      const { registry, router } = routed();
      registry.newIssueRequest.set(asked);
      expect(await router.navigateByUrl('/projects/DSP/settings')).toBe(false);
      expect(registry.newIssueRequest()).toBeNull();
    });

    it('is cleared when its navigation fails', async () => {
      const { registry, router } = routed();
      registry.newIssueRequest.set(asked);
      await expect(router.navigateByUrl('/nowhere')).rejects.toThrow();
      expect(registry.newIssueRequest()).toBeNull();
    });

    it('binds a newer request to its own navigation once an older one was taken', async () => {
      const { registry, router } = routed();
      registry.newIssueRequest.set(asked);
      await router.navigateByUrl('/projects/DSP');
      registry.newIssueRequest.set(null);
      await router.navigateByUrl('/projects/DSP/members');
      registry.newIssueRequest.set({ projectKey: 'DSP', title: null });
      await router.navigateByUrl('/projects/DSP');
      expect(registry.newIssueRequest()).toEqual({ projectKey: 'DSP', title: null });
    });
  });
});
