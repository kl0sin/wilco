import type {
  BoardField,
  GroupSentence,
  IdeaGroup,
  IdeaHealth,
  IdeaRow,
  PersonRef,
} from '@wilco/contracts';
import { mentionForm, withMentions } from '@wilco/contracts';
import type { HealthMark } from '../ui/atoms/health';
import { calendarDays } from '../ui/format/last-change';

/** A status update's sentence as plain text (For you design, "Mentions"): a mention said as "@" and the name it was written with, never its id. The Ideas pages hold no names of the people of each idea's project, so the stored label, the same on every view. */
export const updateWords = (body: string): string =>
  withMentions(body, (_id, label) => `@${label}`);

/** An edit of an update's sentence (shown by `updateWords`) with its mentions put back: each "@" and label the original said, in order, becomes its stored form again; one the edit took out is gone. */
export function withMentionsBack(edited: string, original: string): string {
  const forms: [string, string][] = [];
  withMentions(original, (id, label) => {
    forms.push([`@${label}`, mentionForm(id, label)]);
    return '';
  });
  let out = '';
  let at = 0;
  for (const [said, form] of forms) {
    const found = edited.indexOf(said, at);
    if (found < 0) continue;
    out += edited.slice(at, found) + form;
    at = found + said.length;
  }
  return out + edited.slice(at);
}

/** A day as the signature says it (ideas design, "The row"): "Today", "Yesterday", else "Tue 24 Nov", with the year when it is not this one. Built from Intl parts, as `lastChange` is, so the order stays whatever the locale names; '' for a time that cannot be read. */
export function dayWords(iso: string, now: Date, locale: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const days = calendarDays(at, now);
  if (days === 0) return $localize`Today`;
  if (days === 1) return $localize`Yesterday`;
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
  }).formatToParts(at);
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
  const day = `${part('weekday')} ${at.getDate()} ${part('month')}`;
  return at.getFullYear() === now.getFullYear() ? day : `${day} ${at.getFullYear()}`;
}

export const HEALTH_WORDS: Record<IdeaHealth, () => string> = {
  on_track: () => $localize`On track`,
  at_risk: () => $localize`At risk`,
  off_track: () => $localize`Off track`,
};

/** The share as a row draws it (ideas design, "The share"): nothing; a quiet word ("Nothing attached yet" while the idea is being built, "Not started"); "Delivered" with the done mark; or the done-only bar with "37% done" or "Started" and, only above 0 and below today's share, "from 27% a week ago". */
export type ShareView =
  | { kind: 'quiet'; text: string }
  | { kind: 'delivered'; text: string }
  | { kind: 'bar'; done: number; text: string; from: { text: string; title: string } | null };

/** What the state zone says, worked out once for the drawing and the title link's name. */
export interface StateView {
  mark: HealthMark;
  share: ShareView | null;
  /** Who said the latest word and when: the update's writer, or for a done idea whoever moved it. */
  signer: { person: PersonRef; day: string; edited: boolean } | null;
  /** "Raised by Olek B., Fri 13 Nov" while there is no update. */
  raised: string | null;
  /** The sentence; `bare` for a health alone ("Set to At risk"), drawn quieter. */
  say: { text: string; bare: boolean } | null;
}

function shareView(idea: IdeaRow): ShareView | null {
  const share = idea.delivery;
  if (!share.attached)
    return idea.status.category === 'in_progress'
      ? { kind: 'quiet', text: $localize`Nothing attached yet` }
      : null;
  if (share.empty || (share.done === 0 && share.inProgress === 0))
    return { kind: 'quiet', text: $localize`Not started` };
  if (share.done === 100) return { kind: 'delivered', text: $localize`Delivered` };
  return {
    kind: 'bar',
    done: share.done,
    text: share.done === 0 ? $localize`Started` : $localize`${share.done}:percent:% done`,
    from:
      share.doneWeekAgo > 0 && share.doneWeekAgo < share.done
        ? {
            text: $localize`from ${share.doneWeekAgo}:percent:% a week ago`,
            title: $localize`Of the work attached today, ${share.doneWeekAgo}:percent:% was done a week ago.`,
          }
        : null,
  };
}

/** The idea's state on the row. `shipped` says whether a done idea is in the board's first done status (Shipped) or another (Not doing). */
export function stateView(idea: IdeaRow, shipped: boolean, now: Date, locale: string): StateView {
  if (idea.status.category === 'done') {
    const words = idea.doneWords;
    // A Shipped idea's "Delivered" says no more than Shipped's own done mark beside it: left out, one mark on the row; a share short of all done still says something, and stays (polish 2, point 5).
    const share = shipped ? shareView(idea) : null;
    return {
      mark: shipped ? 'shipped' : 'not_doing',
      share: share?.kind === 'delivered' ? null : share,
      signer: words && { person: words.by, day: dayWords(words.at, now, locale), edited: false },
      raised: null,
      say: words?.note ? { text: words.note, bare: false } : null,
    };
  }
  const update = idea.latestUpdate;
  if (update === null)
    return {
      mark: null,
      share: shareView(idea),
      signer: null,
      raised: $localize`Raised by ${idea.raisedBy.name}:name:, ${dayWords(idea.createdAt, now, locale)}:day:`,
      say: null,
    };
  return {
    mark: update.health,
    share: shareView(idea),
    signer: {
      person: update.author,
      day: dayWords(update.occurredAt, now, locale),
      edited: update.editedAt !== null,
    },
    raised: null,
    say: update.body
      ? { text: updateWords(update.body), bare: false }
      : { text: $localize`Set to ${HEALTH_WORDS[update.health]()}:health:`, bare: true },
  };
}

/** The title link's name for a screen reader (ideas design, "Screen readers"): "Drivers can work a whole shift without signal. On track, 37% done, from 27% a week ago. Jan S., Tue 24 Nov: Tunnel test passed…". */
export function titleName(title: string, state: StateView): string {
  const health =
    state.mark === null
      ? $localize`No update yet`
      : state.mark === 'shipped'
        ? $localize`Shipped`
        : state.mark === 'not_doing'
          ? $localize`Not doing`
          : HEALTH_WORDS[state.mark]();
  const share = state.share && [
    state.share.text,
    ...(state.share.kind === 'bar' && state.share.from ? [state.share.from.text] : []),
  ];
  const first = [health, ...(share ?? [])].join(', ');
  const who = state.signer
    ? `${state.signer.person.name}, ${state.signer.day}${state.say ? `: ${state.say.text}` : ''}`
    : state.raised;
  return [title, first, who].filter(Boolean).join('. ') + (state.signer && state.say ? '' : '.');
}

const GROUP_SENTENCE_WORDS: Record<GroupSentence, () => string> = {
  now: () => $localize`Being built, or about to be`,
  next: () => $localize`Agreed, starting after what is now`,
  later: () => $localize`Worth doing, not planned yet`,
  not_placed: () => $localize`Waiting for a place on a horizon`,
  shipped: () => $localize`Delivered lately`,
  not_doing: () => $localize`Decided against, with the reason`,
  stage_new: () => $localize`Nobody has placed these yet`,
  stage_worked_out: () => $localize`Talking to customers before anyone builds`,
  stage_built: () => $localize`The work is under way in the delivery projects`,
};

/** A group's head as the list words it (ideas design, "Groups"): an option's, status's or person's own name, else the built-in name in this language; the sentence by role, never by label. No count, ever. */
export function groupHead(
  group: IdeaGroup,
  by: string,
  fields: readonly BoardField[],
): { name: string; sentence: string | null } {
  const sentence = group.sentence ? GROUP_SENTENCE_WORDS[group.sentence]() : null;
  const field = by.startsWith('field:') ? fields.find((each) => `field:${each.id}` === by) : null;
  let name = group.name;
  if (group.key === 'shipped') name = $localize`Shipped`;
  else if (group.key === 'not_doing') name = $localize`Not doing`;
  else if (by === 'health')
    name =
      group.key === 'none' ? $localize`No update yet` : HEALTH_WORDS[group.key as IdeaHealth]();
  else if (group.key === 'none' && by === 'owner') name = $localize`Nobody`;
  else if (group.key === 'none' && field) {
    const lower = field.name.toLowerCase();
    name = field.role === 'horizon' ? $localize`Not placed` : $localize`No ${lower}:field:`;
  }
  return { name, sentence };
}

/** The list's name for the reorder motion: only its rows take a view-transition name while a move in our order slides them. */
export const IDEAS_LIST = 'ideas';
