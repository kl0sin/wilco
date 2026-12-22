import { PROJECT_KEY } from '@wilco/contracts';

/** The way back from GitHub (code settings setup design): GitHub always returns to Organisation › GitHub, so a project's Settings › Code and environments keeps the project in this browser tab's `sessionStorage`, which lasts the round trip, when its Connect GitHub or Install it on GitHub is pressed. */
const BACK = 'wilco.code.back';
/** Organisation › GitHub's Create was pressed: back from GitHub, Install it on GitHub takes the focus. */
const CREATED = 'wilco.github.created';
/** The navigation state of Organisation › GitHub's Next: the project's code tab puts the focus on the step to take. */
export const CODE_NEXT = 'wilco.codeNext';

/** A round trip to GitHub takes minutes: a project kept longer ago (a trip left unfinished, the tab kept open) shows no Next on a later visit. */
const BACK_FOR = 60 * 60_000;

export interface CodeBack {
  key: string;
  name: string;
}

export function keepCodeBack(back: CodeBack): void {
  keep(BACK, JSON.stringify({ ...back, at: Date.now() }));
}

/** The project kept, read once: it is forgotten as it is read, so Organisation › GitHub opened any other way shows no Next. Anything but a project's key and name kept within the hour reads as none. */
export function takeCodeBack(): CodeBack | null {
  try {
    const back = JSON.parse(take(BACK) ?? 'null') as (Partial<CodeBack> & { at?: unknown }) | null;
    return typeof back?.key === 'string' &&
      PROJECT_KEY.test(back.key) &&
      typeof back.name === 'string' &&
      typeof back.at === 'number' &&
      Date.now() - back.at < BACK_FOR
      ? { key: back.key, name: back.name }
      : null;
  } catch {
    return null;
  }
}

export function keepCreated(): void {
  keep(CREATED, '1');
}

export function takeCreated(): boolean {
  return take(CREATED) !== null;
}

/** A browser that keeps nothing (storage off or full) keeps nothing here either: there is simply no Next. */
function keep(item: string, value: string): void {
  try {
    sessionStorage.setItem(item, value);
  } catch {
    return;
  }
}

function take(item: string): string | null {
  try {
    const value = sessionStorage.getItem(item);
    sessionStorage.removeItem(item);
    return value;
  } catch {
    return null;
  }
}
