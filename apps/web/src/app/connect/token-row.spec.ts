import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Token } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { FLT, NOW_ISO, OPS, token } from './testing';
import { TokenRow } from './token-row';

@Component({
  imports: [TokenRow],
  template: `
    <ul>
      @for (item of tokens(); track item.id) {
        <li>
          <app-token-row
            [token]="item"
            [ended]="ended()"
            [busy]="busy() === item.id"
            (revoke)="revoked.push($event.id)"
          />
        </li>
      }
    </ul>
  `,
})
class Host {
  readonly tokens = signal<Token[]>([]);
  readonly ended = signal(false);
  readonly busy = signal<string | null>(null);
  readonly revoked: string[] = [];
}

const DAY = 86_400_000;
const at = (ms: number) => new Date(Date.parse(NOW_ISO) + ms).toISOString();

async function render(tokens: Token[], ended = false) {
  TestBed.configureTestingModule({
    providers: [{ provide: NOW, useValue: () => new Date(NOW_ISO) }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.tokens.set(tokens);
  fixture.componentInstance.ended.set(ended);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const rows = [...el.querySelectorAll('li')];
  const text = (node: Element | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const nameOf = (node: Element | null | undefined) =>
    (node?.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent?.trim())
      .join(' ');
  return { fixture, el, rows, text, nameOf };
}

describe('TokenRow', () => {
  it('shows the name, the prefix, the access and the projects, and names Revoke by the verb and the token', async () => {
    const { rows, text, nameOf } = await render([
      token('d1'),
      token('d2', { name: 'Codex, Fleet only', scope: 'issues:write', projects: [FLT, OPS] }),
    ]);
    const [first, second] = rows;
    expect(text(first)).toContain('Claude Code on laptop');
    expect(text(first)).toContain('wilco_3f9a1c2e');
    expect(text(first)).toContain('Read only');
    expect(text(first)).toContain('All projects');
    expect(text(second)).toContain('Read and change');
    expect(text(second)).toContain('Projects: FLT OPS');
    const revoke = second?.querySelector('button');
    expect([revoke?.textContent?.trim(), nameOf(revoke)]).toEqual([
      'Revoke',
      'Revoke Codex, Fleet only',
    ]);
  });

  it('says "Not used yet" and "Last used 2 minutes ago"', async () => {
    const { rows, text } = await render([
      token('d1'),
      token('d2', { lastUsedAt: at(-2 * 60_000) }),
    ]);
    expect(text(rows[0])).toContain('Not used yet');
    expect(text(rows[1])).toContain('Last used 2 minutes ago');
  });

  it('says which assistant used it last, by the name people know or as it was sent', async () => {
    const { rows, text } = await render([
      token('d1', { lastUsedAt: at(-2 * 60_000), lastClient: 'claude-code' }),
      token('d2', { lastUsedAt: at(-2 * 60_000), lastClient: 'zed-agent' }),
    ]);
    expect(text(rows[0])).toContain('Last used 2 minutes ago by Claude Code');
    expect(text(rows[1])).toContain('Last used 2 minutes ago by zed-agent');
  });

  it('puts each time in a time element with its datetime, and nothing else', async () => {
    const used = at(-2 * 60_000);
    const { rows } = await render([token('d2', { lastUsedAt: used })]);
    expect(
      [...(rows[0]?.querySelectorAll('time') ?? [])].map((time) => [
        time.getAttribute('datetime'),
        time.textContent?.trim(),
      ]),
    ).toEqual([
      [used, '2 minutes ago'],
      ['2027-02-17T10:00:00.000Z', 'in 89 days'],
    ]);
  });

  it('warns from 7 days before the expiry, in words and the warn chip', async () => {
    const { rows, text } = await render([
      token('d1', { expiresAt: at(7 * DAY) }),
      token('d2', { expiresAt: at(7 * DAY + 60_000) }),
      token('d3', { expiresAt: at(3 * DAY - 3_600_000) }),
    ]);
    expect(rows.map((row) => row.querySelector('app-chip[data-tone="warn"]') !== null)).toEqual([
      true,
      false,
      true,
    ]);
    expect(text(rows[0])).toContain('Expires in 7 days');
    expect(text(rows[1])).toContain('Expires in 8 days');
    expect(text(rows[2]?.querySelector('app-chip[data-tone="warn"]') ?? undefined)).toBe(
      'Expires in 3 days',
    );
  });

  it('counts projects that are no longer visible without naming them', async () => {
    const { rows, text } = await render([
      token('d1', { projects: [FLT], hiddenProjects: 1 }),
      token('d2', { projects: [], hiddenProjects: 2 }),
    ]);
    expect(text(rows[0])).toContain('FLT 1 project no longer visible');
    expect(text(rows[1])).toContain('2 projects no longer visible');
    expect(text(rows[1])).not.toContain('All projects');
  });

  it('offers Revoke only while active, says so with its spinner while it runs, and passes the token on', async () => {
    const { fixture, rows } = await render([token('d1')]);
    const revoke = rows[0]?.querySelector('button');
    revoke?.click();
    expect(fixture.componentInstance.revoked).toEqual([token('d1').id]);
    fixture.componentInstance.busy.set(token('d1').id);
    await fixture.whenStable();
    expect(revoke?.getAttribute('aria-busy')).toBe('true');
    revoke?.click();
    expect(fixture.componentInstance.revoked).toHaveLength(1);
  });

  it('says when an ended token ended and when it was last used, without Revoke', async () => {
    const { rows, text } = await render(
      [
        token('e1', {
          revokedAt: '2026-11-20T09:00:00.000Z',
          lastUsedAt: '2026-11-19T10:00:00.000Z',
        }),
        token('e2', { expiresAt: '2026-11-12T10:00:00.000Z' }),
      ],
      true,
    );
    expect(rows.map((row) => row.querySelector('button'))).toEqual([null, null]);
    expect(text(rows[0])).toContain('Revoked 20 Nov');
    expect(text(rows[0])).toContain('Last used yesterday');
    expect(text(rows[1])).toContain('Expired 12 Nov');
    expect(text(rows[1])).toContain('Never used');
    expect(rows[1]?.querySelector('time')?.getAttribute('datetime')).toBe(
      '2026-11-12T10:00:00.000Z',
    );
  });
});
