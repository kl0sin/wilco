import type { Config } from '../config/config.js';
import { backoffMinutes, failureOf, MailOutbox } from './outbox.js';

describe('the outbox', () => {
  it('runs its passes with mail turned off too, so old mail is still removed', () => {
    const config = { nodeEnv: 'production', baseUrl: 'https://wilco.example.com' } as Config;
    const outbox = new MailOutbox(null as never, config, null as never);
    const run = vi.spyOn(outbox, 'run').mockResolvedValue(0);
    outbox.onApplicationBootstrap();
    outbox.onApplicationShutdown();
    expect(run).toHaveBeenCalledTimes(1);
  });

  // Email sign-in design, "The link": a sign-in mail is sent at once, not at the next pass.
  it('sends a mail just queued at once, or right after the pass already sending', async () => {
    const config = { nodeEnv: 'production', baseUrl: 'https://wilco.example.com' } as Config;
    const outbox = new MailOutbox(null as never, config, null as never);
    let finish: (sent: number) => void = () => undefined;
    const run = vi
      .spyOn(outbox, 'run')
      .mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    outbox.sendSoon();
    expect(run).toHaveBeenCalledTimes(1);
    outbox.sendSoon();
    outbox.sendSoon();
    expect(run).toHaveBeenCalledTimes(1);
    finish(1);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    finish(0);
    await new Promise((resolve) => setTimeout(resolve));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('waits twice as long after each failure, and gives up after the eighth', () => {
    expect([1, 2, 3, 7, 8, 9].map(backoffMinutes)).toEqual([2, 4, 8, 128, null, null]);
  });

  it('keeps a failure by its code, or its first line with no address or link in it', () => {
    expect(
      failureOf(
        Object.assign(new Error('Recipient lena@northwind.example refused'), {
          code: 'EENVELOPE',
          responseCode: 550,
        }),
      ),
    ).toBe('EENVELOPE 550');
    expect(
      failureOf(Object.assign(new Error('Greeting never received'), { code: 'ETIMEDOUT' })),
    ).toBe('ETIMEDOUT');
    expect(
      failureOf(new Error('550 5.1.1 <lena@northwind.example>: unknown user\nmore detail')),
    ).toBe('550 5.1.1 <<address>>: unknown user');
    expect(
      failureOf(
        new Error('554 spam: https://wilco.example.com/sign-in/link?token=abc&new=1 listed'),
      ),
    ).toBe('554 spam: <link> listed');
    expect(failureOf('mailbox full for marek@northwind.example')).toBe(
      'mailbox full for <address>',
    );
  });
});
