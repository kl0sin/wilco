import type { Kysely } from 'kysely';
import type { DB } from '../db/db.types.js';
import { RuleRunner } from './rule-runs.js';

// The runner's one drain at a time (code rules design, decision 10): a kick while a drain runs is never lost.
describe('RuleRunner', () => {
  it('drains again for a kick that lands after the last pass but before the drain ends', async () => {
    const runner = new RuleRunner({} as Kysely<DB>);
    let finish!: () => void;
    const first = new Promise<void>((resolve) => (finish = resolve));
    const drain = vi
      .spyOn(runner as unknown as { drain: () => Promise<void> }, 'drain')
      .mockReturnValueOnce(first)
      .mockResolvedValue(undefined);
    runner.kick();
    // Runs after the loop has read `again` for the last time, before the drain's `finally`.
    void first.then(() => runner.kick());
    finish();
    await runner.idle();
    expect(drain).toHaveBeenCalledTimes(2);
  });
});
