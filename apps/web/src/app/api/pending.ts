import type { PendingTasks } from '@angular/core';

/** Runs `work` as a pending task, so `whenStable()` waits for it, and answers the work's own promise (`PendingTasks.run` answers nothing). A failure belongs to the caller, who holds that promise: the task only waits for it to settle, so it never becomes a second, unhandled rejection. Every store's requests go through it. */
export function trackPending<T>(tasks: PendingTasks, work: () => Promise<T>): Promise<T> {
  const done = work();
  tasks.run(() =>
    done.then(
      () => undefined,
      () => undefined,
    ),
  );
  return done;
}
