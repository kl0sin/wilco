import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { IssuePage } from './issue-page';
import { FLEET, fleetIssue } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const NOT_SAVED = 'Your change was not saved. Try again.';
const MORE_FAILED = 'Earlier changes could not be loaded. Try again.';

describe('IssuePage, what a save says', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps each outcome to its sentence and dismisses only its own', async () => {
    const anna = { id: ANNA.user.id, name: ANNA.user.name, image: null };
    const server = fakeServer({
      'GET /issues/FLT-449': ok(fleetIssue()),
      'GET /projects/FLT': ok(FLEET),
      'GET /issues/FLT-449/history': ok({ items: [], nextCursor: 'c1' }),
      'GET /issues/FLT-449/history?cursor=c1': { status: 500, body: '' },
      'GET /projects/FLT/people': ok([anna]),
      'PATCH /issues/FLT-449': [
        { status: 422, body: { statusCode: 422, code: 'invalid', message: 'Refused.' } },
        ok(fleetIssue({ version: 4, assignee: anna })),
        ok(fleetIssue({ version: 5, assignee: anna, priority: 'low' })),
      ],
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(IssuePage);
    fixture.componentRef.setInput('key', 'FLT-449');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const toast = () => TestBed.inject(ToastService).message();
    /** The Assignee trigger's name: its label and the value it shows (aria-labelledby). */
    const assignee = () => {
      const row = [...el.querySelectorAll('dt')].find(
        (dt) => dt.textContent?.trim() === 'Assignee',
      );
      const ids = row?.nextElementSibling?.querySelector('button')?.getAttribute('aria-labelledby');
      return (ids ?? '')
        .split(' ')
        .map((id) => document.getElementById(id))
        .map((part) =>
          [...(part?.childNodes ?? [])]
            .filter((node) => node.nodeType !== Node.COMMENT_NODE)
            .filter((node) => (node as Element).getAttribute?.('aria-hidden') !== 'true')
            .map((node) => node.textContent)
            .join(''),
        )
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    };
    const pick = async (term: string, item: string) => {
      const row = [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === term);
      row?.nextElementSibling?.querySelector('button')?.click();
      await fixture.whenStable();
      // The rail's pickers are listboxes (wave C decision 4); an option is named by its label.
      [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
        .find((option) => option.querySelector('.tw\\:sr-only')?.textContent?.trim() === item)
        ?.click();
      await fixture.whenStable();
    };

    await pick('Assignee', 'Anna K.'); // refused
    expect([toast(), assignee()]).toEqual([NOT_SAVED, 'Assignee: Unassigned']);
    await pick('Assignee', 'Unassigned'); // the value it has: closed, nothing saved
    expect(toast()).toBe(NOT_SAVED);
    await pick('Assignee', 'Anna K.'); // saved
    expect([toast(), assignee()]).toEqual([null, 'Assignee: Anna K.']);

    [...el.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Show earlier changes')
      ?.click();
    await fixture.whenStable();
    expect(toast()).toBe(MORE_FAILED);
    await pick('Priority', 'Low'); // saved, but the toast is not a save's
    expect(toast()).toBe(MORE_FAILED);
    expect(server.calls.filter((call) => call.method === 'PATCH')).toHaveLength(3);
  });
});
