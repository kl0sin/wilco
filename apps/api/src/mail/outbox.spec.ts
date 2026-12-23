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

  it('waits twice as long after each failure, and gives up after the eighth', () => {
    expect([1, 2, 3, 7, 8, 9].map(backoffMinutes)).toEqual([2, 4, 8, 128, null, null]);
  });

  it('keeps a failure by its code, or its first line with no address in it', () => {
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
    expect(failureOf('mailbox full for marek@northwind.example')).toBe(
      'mailbox full for <address>',
    );
  });
});
