import { Injectable, InjectionToken, type Signal, signal } from '@angular/core';
import type { PersonRef, Via } from '@wilco/contracts';

/** Who changed a card, a row or a field just now: the face and name the who-tag shows. */
export interface Who {
  person: PersonRef;
  client: string | null;
}

/** The tags a page shows, by issue key (or field), for the parts under it that cannot be handed an input: a board card reads it as it reads `FOOT_LINES`. */
export const LIVE_TAGS = new InjectionToken<Signal<ReadonlyMap<string, Who>>>('LIVE_TAGS');

/** The key of the newest change someone else made to an issue, which the issue's header shows beside its status while Details is folded (under 640 px). */
export const NEWEST_CHANGE = 'newest';

/** A tag stands this long, its fade-out included (the who-tag's 4 s and `--dur-base`). */
export const TAG_MS = 4400;

interface Changed {
  key: string;
  lastChange: { actor: PersonRef | null; via?: Via; clientName?: string | null; at: string } | null;
}

/** The channel as the tag says it: the assistant's own name over MCP, nothing for the app. */
export const clientOf = (change: { via?: Via; clientName?: string | null }): string | null =>
  change.via === 'mcp' ? (change.clientName ?? 'MCP') : null;

/** The cards or rows a live read changed whose last change is someone else's (not `me`, not wilco itself): new ones, and those whose last change is newer than before. */
export function othersChanged(
  before: readonly Changed[],
  after: readonly Changed[],
  me: string | null,
): Map<string, Who> {
  const was = new Map(before.map((item) => [item.key, item.lastChange?.at ?? null]));
  const found = new Map<string, Who>();
  for (const item of after) {
    const change = item.lastChange;
    if (!change?.actor || change.actor.id === me) continue;
    if (was.has(item.key) && was.get(item.key) === change.at) continue;
    found.set(item.key, { person: change.actor, client: clientOf(change) });
  }
  return found;
}

/** The who-tags of one page (live updates design, option B): each stands 4 s, then goes. Provided by the page. */
@Injectable()
export class LiveTags {
  private readonly value = signal<ReadonlyMap<string, Who>>(new Map());
  readonly tags = this.value.asReadonly();

  show(found: ReadonlyMap<string, Who>): void {
    if (found.size === 0) return;
    // A new object per tag: a part that tracks it draws its who-tag anew, so a tag shown again starts again.
    this.value.update((tags) => new Map([...tags, ...found]));
    setTimeout(
      () =>
        this.value.update(
          (tags) => new Map([...tags].filter(([key, who]) => found.get(key) !== who)),
        ),
      TAG_MS,
    );
  }
}
