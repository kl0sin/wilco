import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { codeIssueEnvironmentsSchema } from '@wilco/contracts';
import { fakeServer } from '../api/testing';
import { SessionStore } from '../session/session.store';
import { NOW } from '../ui/format/now';
import { CODE_NOW, DSP_216_WHERE, DSP_221_WHERE, DSP_224_WHERE, ENVIRONMENTS } from './testing';
import { WhereCard, furthest, sinceDay, whereCard } from './where-card';

describe('where an issue is: the words', () => {
  it('fixtures parse through the contract', () => {
    for (const where of [DSP_221_WHERE, DSP_224_WHERE, DSP_216_WHERE])
      expect(codeIssueEnvironmentsSchema.safeParse(where).success).toBe(true);
  });

  it('says the Details row’s quiet words by the day', () => {
    const at = (offset: number, h = 9) => new Date(2026, 11, 3 + offset, h, 40);
    expect(
      [new Date(CODE_NOW.getTime() - 20_000), at(0), at(-1), at(-2), at(-20)].map((when) =>
        sinceDay(when, CODE_NOW),
      ),
    ).toEqual(['just now', 'since today', 'since yesterday', 'since Tue', 'since 13 Nov']);
    expect(furthest(DSP_221_WHERE)?.name).toBe('staging');
    expect(furthest(DSP_224_WHERE)).toBeNull();
  });

  it('draws the card: each environment in order, who took it there, what is next, the open pull request', () => {
    expect(whereCard(DSP_221_WHERE, CODE_NOW)).toEqual({
      head: 'On staging since yesterday 09:40',
      rows: [
        {
          name: 'dev',
          branch: 'main',
          right: 'Tue 14:02',
          sub: `#${128} · 4e1a9c2 · merged by Jan S.`,
          reached: true,
          current: false,
        },
        {
          name: 'staging',
          branch: 'release/*',
          right: 'yesterday 09:40',
          sub: '9f2c1e0 · promoted by maja-w',
          reached: true,
          current: true,
        },
        {
          name: 'production',
          branch: 'production',
          right: 'next, with 2.4',
          sub: null,
          reached: false,
          current: false,
        },
      ],
      open: [`#${133} open, not merged, waiting for Tom R.`],
    });
    const none = whereCard(DSP_224_WHERE, CODE_NOW);
    expect([none.head, none.rows.map((row) => row.right)]).toEqual([
      'Not on any environment yet',
      ['next', 'not yet', 'not yet'],
    ]);
    // Without an open release the last one is plain "next"; one reached a moment ago is "just now".
    const now = new Date(Date.parse(DSP_216_WHERE.environments[2]!.reached!.at) + 30_000);
    expect(whereCard(DSP_216_WHERE, now).head).toBe('On production just now');
  });

  it('says who pushed a commit straight to the first environment, merged only with a pull request', () => {
    const first = DSP_221_WHERE.environments[0]!;
    const pushed = {
      ...DSP_221_WHERE,
      environments: [
        {
          ...first,
          reached: { ...first.reached!, how: 'key_in_message' as const, pullRequest: null },
        },
        ...DSP_221_WHERE.environments.slice(1),
      ],
    };
    expect(whereCard(pushed, CODE_NOW).rows[0]!.sub).toBe('4e1a9c2 · pushed by Jan S.');
  });
});

describe('WhereCard', () => {
  afterEach(() => vi.restoreAllMocks());

  function render(given: boolean) {
    const server = fakeServer({
      'GET /issues/DSP-221/environments': { status: 200, body: DSP_221_WHERE },
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NOW, useValue: () => CODE_NOW },
        {
          provide: SessionStore,
          useValue: { refresh: () => Promise.resolve(), person: signal({ id: 'anna' }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(WhereCard);
    fixture.componentRef.setInput('issueKey', 'DSP-221');
    fixture.componentRef.setInput('words', 'staging');
    fixture.componentRef.setInput('after', 'since yesterday');
    if (given) fixture.componentRef.setInput('where', DSP_221_WHERE);
    document.body.append(fixture.nativeElement as HTMLElement);
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    const card = () => document.querySelector<HTMLElement>('[role="tooltip"]');
    return { fixture, button, card, calls: server.calls };
  }

  it('opens on focus, carries its words as the word’s description, and closes on Escape and blur; the card holds no control', async () => {
    const { fixture, button, card } = render(true);
    await fixture.whenStable();
    expect(button.textContent?.replace(/\s+/g, ' ').trim()).toBe('staging · since yesterday');
    button.focus();
    await fixture.whenStable();
    expect(card()?.querySelector('.head')?.textContent).toBe('On staging since yesterday 09:40');
    expect(button.getAttribute('aria-description')).toBe(
      `On staging since yesterday 09:40. dev main: Tue 14:02, #${128} · 4e1a9c2 · merged by Jan S.. staging release/*: yesterday 09:40, 9f2c1e0 · promoted by maja-w. production production: next, with 2.4. #${133} open, not merged, waiting for Tom R.`,
    );
    expect(card()?.querySelectorAll('button, a, input')).toHaveLength(0);
    // Open, it takes Escape before a preview around it does (`data-takes-escape`).
    expect(button.hasAttribute('data-takes-escape')).toBe(true);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(card()).toBeNull();
    expect(button.hasAttribute('data-takes-escape')).toBe(false);
    button.click();
    await fixture.whenStable();
    expect(card()).not.toBeNull();
    button.blur();
    await fixture.whenStable();
    expect(card()).toBeNull();
    fixture.destroy();
  });

  it('on a list’s row reads the issue’s environments on its first opening only', async () => {
    const { fixture, button, card, calls } = render(false);
    await fixture.whenStable();
    expect(calls).toHaveLength(0);
    button.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await fixture.whenStable();
    expect(card()?.querySelectorAll('li')).toHaveLength(ENVIRONMENTS.length);
    button.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    button.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await fixture.whenStable();
    expect(calls.map((call) => call.path)).toEqual(['/issues/DSP-221/environments']);
    fixture.destroy();
  });

  it('opens and closes on a mouse’s hover only: a finger’s touch waits for its tap', async () => {
    const { fixture, button, card } = render(true);
    await fixture.whenStable();
    button.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await fixture.whenStable();
    expect(card()).toBeNull();
    button.click();
    await fixture.whenStable();
    button.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'touch' }));
    await fixture.whenStable();
    expect(card()).not.toBeNull();
    fixture.destroy();
  });
});
