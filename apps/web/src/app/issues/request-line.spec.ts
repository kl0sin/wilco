import { TestBed } from '@angular/core/testing';
import type { IssueRequest } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { RequestLine, targetParts } from './request-line';

const NOW_AT = new Date('2026-12-17T10:00:00.000Z');
const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const REQUEST: IssueRequest = {
  number: 14,
  requester: { id: id(1), name: 'Lena P.', image: null },
  company: { id: id(2), name: 'Northwind Logistics', mark: 'Northwind' },
  message: 'Gate 3 scanner offline.',
  files: [],
  sentAt: '2026-12-17T09:20:00.000Z',
  follows: null,
  clock: {
    kind: 'due',
    target: 'reply',
    at: '2026-12-17T10:40:00.000Z',
    soonAt: '2026-12-17T09:40:00.000Z',
  },
  waitingSince: '2026-12-17T09:20:00.000Z',
  firstReplyDueAt: '2026-12-17T10:40:00.000Z',
  firstRepliedAt: null,
  firstReplyMinutes: null,
  firstReplyTargetMinutes: 80,
  solveDueAt: null,
  dayMinutes: 480,
  live: true,
};
const words = (request: Partial<IssueRequest>, now = NOW_AT) =>
  targetParts({ ...REQUEST, ...request }, now, 'en-US').map((part) => [part.text, part.tone]);

describe('targetParts', () => {
  it('says the first reply due, orange in its last quarter, and late once past', () => {
    expect(words({})).toEqual([['First reply due in 40 min', 'soon']]);
    expect(words({}, new Date('2026-12-17T12:40:00.000Z'))).toEqual([
      ['First reply 2 h late', 'late'],
    ]);
  });

  it('says how the first reply went once it came, then the solve time', () => {
    expect(
      words({
        firstRepliedAt: '2026-12-17T09:50:00.000Z',
        firstReplyMinutes: 120,
        firstReplyTargetMinutes: 240,
        clock: {
          kind: 'due',
          target: 'solve',
          at: '2026-12-23T14:20:00.000Z',
          soonAt: '2026-12-23T10:00:00.000Z',
        },
        solveDueAt: '2026-12-23T14:20:00.000Z',
      })[0],
    ).toEqual(['Replied in 2 h, target 4 h', null]);
  });

  it('says how long the customer has waited without targets, and nothing once no longer live', () => {
    expect(words({ clock: null, firstReplyDueAt: null, firstReplyTargetMinutes: null })).toEqual([
      ['Waiting 40 min', null],
    ]);
    expect(words({ live: false })).toEqual([]);
  });
});

describe('RequestLine', () => {
  it('says who raised it and opens the preview as that person', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: NOW, useValue: () => NOW_AT }] });
    const fixture = TestBed.createComponent(RequestLine);
    fixture.componentRef.setInput('request', REQUEST);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.raised .words')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Raised by Lena P., Northwind Logistics, through support',
    );
    const view = el.querySelector('a')!;
    expect([
      view.textContent?.trim(),
      view.getAttribute('href'),
      view.getAttribute('target'),
    ]).toEqual(['View as customer', `/support?preview=${id(2)}&person=${id(1)}`, '_blank']);
    expect(el.querySelector('.targets app-request-time')?.getAttribute('data-tone')).toBe('soon');
  });
});
