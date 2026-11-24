import {
  DestroyRef,
  EnvironmentInjector,
  createEnvironmentInjector,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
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
});
