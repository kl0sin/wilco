import { Component, inject } from '@angular/core';
import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { IdeasBoard } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { IdeaActs } from './idea-acts';
import { IdeaGroups } from './idea-groups';
import { IdeasStore } from './ideas.store';
import { ideasBoard } from './testing';

/** Friday 27 November 2026, 10:00 in the browser's zone (ideas plan, call 8). */
export const CLOCK = new Date(2026, 10, 27, 10, 0);

/** The list's groups as the page draws them, with the row's acts the page provides. */
@Component({
  imports: [IdeaGroups],
  providers: [IdeaActs],
  template: `<app-idea-groups [board]="store.board()" [now]="now" />`,
})
class RowsHost {
  protected readonly store = inject(IdeasStore);
  protected readonly now = CLOCK;
}

/** For specs only: the board read from a fake server and drawn as the list's groups, with the acts of people on the board; `board` is the first answer of `GET /ideas`, `routes` the rest. */
export async function renderRows(
  routes: Record<string, Reply | readonly Reply[]> = {},
  board: IdeasBoard = ideasBoard(),
) {
  vi.useFakeTimers({ now: CLOCK, toFake: ['Date'] });
  const server = fakeServer({ 'GET /ideas': { status: 200, body: board }, ...routes });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(ANNA), signOut: () => Promise.resolve(true) },
      },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(IdeasStore);
  await store.load();
  const fixture = TestBed.createComponent(RowsHost);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const toasts = TestBed.inject(ToastService);
  const row = (key: string) => el.querySelector<HTMLElement>(`li[data-key="${key}"]`)!;
  /** Waits for every request (each a pending task) and the renders after it; no real-time wait. */
  const settle = async () => {
    await fixture.whenStable();
    await fixture.whenStable();
  };
  const writes = () =>
    server.calls
      .filter((call) => call.method !== 'GET')
      .map((call) => [call.method, call.path, call.body]);
  return { fixture, el, server, store, toasts, row, settle, writes };
}

/** The options of the open select's list, by their names. */
export const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
export const option = (name: string) =>
  options().find((each) => each.textContent?.replace(/\s+/g, ' ').trim().endsWith(name));
