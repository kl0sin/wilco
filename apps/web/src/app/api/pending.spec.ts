import { ApplicationRef, PendingTasks } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { trackPending } from './pending';

describe('trackPending', () => {
  it('answers the work’s own promise, and the app is stable only once it settled', async () => {
    const tasks = TestBed.inject(PendingTasks);
    let finish: (value: string) => void = () => undefined;
    const answer = trackPending(tasks, () => new Promise<string>((resolve) => (finish = resolve)));
    let stable = false;
    void TestBed.inject(ApplicationRef)
      .whenStable()
      .then(() => (stable = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(stable).toBe(false);
    finish('done');
    expect(await answer).toBe('done');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(stable).toBe(true);
  });
  it('passes a failure on, and still lets the app become stable', async () => {
    const tasks = TestBed.inject(PendingTasks);
    await expect(trackPending(tasks, () => Promise.reject(new Error('lost')))).rejects.toThrow(
      'lost',
    );
    await TestBed.inject(ApplicationRef).whenStable();
  });
});
