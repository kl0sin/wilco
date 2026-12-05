import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { setRoute } from '../../route-testing';
import { HelpHome } from './help-home';

describe('HelpHome', () => {
  it('takes the first of a repeated ?q= and ?cat=', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ pages: [], images: {} }), { status: 200 }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(HelpHome);
    setRoute('queryParams', { q: ['release', 'sprint'], cat: ['plan', 'ideas'] });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector<HTMLInputElement>('#help-q')?.value).toBe('release');
    expect(el.querySelector<HTMLInputElement>('input[type=radio]:checked')?.value).toBe('plan');
  });
});
