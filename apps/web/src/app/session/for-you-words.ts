import type {
  ComingSprint,
  ForYouAct,
  ForYouItem,
  ForYouPlan,
  ForYouStands,
  IdeaHealth,
  PersonRef,
} from '@wilco/contracts';
import type { CommandVerb } from '../commands/command-registry';

// For you's words (design "The sentence on each row" and "Every sentence a person reads"), built from the read's acts. In `session/`, a service area, so the page, and later the views' foot line, reach it without a door (design call 39); imported only by lazy code. Times come in as words: a service draws no pipe.

/** A piece of a sentence: names (and "You") are strong. */
export interface ReasonPart {
  text: string;
  strong?: true;
}

// A name inside a translated sentence is wrapped in these two marks and cut out again as a strong part, so the translation keeps the name's place.
const OPEN = '\u0001';
const CLOSE = '\u0002';
const strong = (name: string) => `${OPEN}${name}${CLOSE}`;

function parts(sentence: string): ReasonPart[] {
  const found: ReasonPart[] = [];
  for (const [index, piece] of sentence.split(new RegExp(`[${OPEN}${CLOSE}]`)).entries())
    if (piece) found.push(index % 2 === 1 ? { text: piece, strong: true } : { text: piece });
  return found;
}

const HEALTH: Record<IdeaHealth, () => string> = {
  on_track: () => $localize`On track`,
  at_risk: () => $localize`At risk`,
  off_track: () => $localize`Off track`,
};

/** The priorities by name, as the Activity list says them (`PRIORITY_NAMES` in ui/atoms/priority-label.ts, which a service may not import); the history holds the value ("high"). An old value it does not know is said as it is. */
const PRIORITY: Readonly<Record<string, () => string>> = {
  highest: () => $localize`Highest`,
  high: () => $localize`High`,
  medium: () => $localize`Medium`,
  low: () => $localize`Low`,
  lowest: () => $localize`Lowest`,
};

/** The acts that carry the newest comment's words: the quote goes after the run that holds the newest of them. */
const QUOTED: readonly ForYouAct['kind'][] = [
  'mentioned',
  'commented',
  'answered',
  'updated',
  'health',
];

/** One act as a verb phrase without its subject ("moved it to Review"); null for a kind this delivery does not tell. */
function phrase(act: ForYouAct): string | null {
  switch (act.kind) {
    case 'mentioned':
      // A mention that came with a move names the status; one with an assignment joins it: "assigned it to you and mentioned you".
      return act.status
        ? $localize`moved it to ${act.status}:status: and mentioned you`
        : $localize`mentioned you`;
    case 'mentioned_in_description':
      return $localize`mentioned you in the description`;
    case 'assigned_you':
      return $localize`assigned it to you`;
    case 'created_assigned_you':
      return $localize`created it and assigned it to you`;
    case 'took_off_you':
      return act.person
        ? $localize`took it off you and gave it to ${strong(act.person.name)}:person:`
        : $localize`took it off you`;
    case 'took':
      return $localize`took it`;
    case 'answered':
      return $localize`answered you`;
    case 'commented':
      // A customer writes in the portal; a colleague comments. On a done request, when it came (solved-when-shipped design, "For you").
      if (act.after === 'solved') return $localize`wrote after it was solved`;
      if (act.after === 'closed') return $localize`wrote after it was closed`;
      if (act.after === 'fixed') return $localize`wrote while its fix is on its way`;
      return act.viaPortal ? $localize`wrote` : $localize`commented`;
    case 'updated':
    case 'health':
      return act.health
        ? $localize`set it to ${HEALTH[act.health]()}:health:`
        : $localize`posted an update`;
    case 'moved':
      return $localize`moved it to ${act.status ?? ''}:status:`;
    case 'blocker_closed':
      return $localize`closed ${act.blocker?.key ?? ''}:key:, which blocked it`;
    case 'delivered':
      return $localize`closed ${act.delivery?.key ?? ''}:key:, which delivers this idea`;
    case 'created':
      return act.viaPortal ? $localize`raised it in the portal` : $localize`created it`;
    case 'restored':
      return $localize`restored it`;
    case 'changed':
      return changed(act);
    default:
      return null;
  }
}

function changed({ field, value, was, person }: ForYouAct): string | null {
  switch (field) {
    case 'assignee':
      return value !== null && value !== undefined
        ? $localize`assigned it to ${strong(person?.name ?? value)}:person:`
        : $localize`took it off ${strong(person?.name ?? '')}:person:`;
    case 'title':
      return $localize`renamed it`;
    case 'description':
      return $localize`changed the description`;
    case 'type':
      return $localize`changed the type to ${value ?? ''}:type:`;
    case 'priority': {
      const name = value && Object.hasOwn(PRIORITY, value) ? PRIORITY[value]?.() : value;
      return $localize`changed the priority to ${name ?? ''}:priority:`;
    }
    case 'size':
      return $localize`changed the size to ${value ?? ''}:size:`;
    case 'labels':
      return $localize`changed the labels`;
    case 'color':
      return $localize`changed the colour`;
    case 'custom':
      return $localize`changed ${value ?? ''}:field:`;
    case 'sprint':
      return value
        ? $localize`added it to ${value}:sprint:`
        : $localize`took it out of ${was ?? ''}:sprint:`;
    case 'release':
      return value
        ? $localize`moved it to ${value}:release:`
        : $localize`took it out of ${was ?? ''}:release:`;
    case 'parent':
      return value
        ? $localize`put it in ${value}:epic:`
        : $localize`took it out of ${was ?? ''}:epic:`;
    default:
      return null;
  }
}

/** A person's phrases joined: "a", "a and b", "a, b and c"; with acts not told (more than three, or more than the read sent), "a and made other changes", "a, b and made other changes". A phrase that ends in a clause of its own ("closed DSP-2, which delivers this idea") takes a comma before the "and" that follows it. */
function joined(phrases: readonly string[], clauses: readonly boolean[], other: boolean): string {
  const [a = '', b = '', c = ''] = phrases;
  if (other || phrases.length > 3) {
    if (phrases.length === 1)
      return clauses[0]
        ? $localize`${a}:a:, and made other changes`
        : $localize`${a}:a: and made other changes`;
    return clauses[1]
      ? $localize`${a}:a:, ${b}:b:, and made other changes`
      : $localize`${a}:a:, ${b}:b: and made other changes`;
  }
  if (phrases.length === 1) return a;
  if (phrases.length === 2)
    return clauses[0] ? $localize`${a}:a:, and ${b}:b:` : $localize`${a}:a: and ${b}:b:`;
  return clauses[1]
    ? $localize`${a}:a:, ${b}:b:, and ${c}:c:`
    : $localize`${a}:a:, ${b}:b: and ${c}:c:`;
}

/** The kinds whose phrase ends in a clause of its own ("…, which blocked it"). */
const CLAUSED: readonly ForYouAct['kind'][] = ['blocker_closed', 'delivered'];

/** One person's acts in a row, said as one clause. */
interface Run {
  actor: PersonRef | null;
  mine: boolean;
  phrases: string[];
  clauses: boolean[];
  quoted: boolean;
}

/** The acts oldest first, one run per person in a row (the person's own token apart), the same act twice in a row said once; `quoted` on the run that holds the newest comment. */
function runsOf(item: ForYouItem, me: string): Run[] {
  const runs: Run[] = [];
  const lastQuoted = item.acts.map((act) => QUOTED.includes(act.kind)).lastIndexOf(true);
  for (const [index, act] of item.acts.entries()) {
    const said = phrase(act);
    if (said === null) continue;
    const mine = act.viaMcp && act.actor?.id === me;
    const last = runs.at(-1);
    const run =
      last && last.actor?.id === act.actor?.id && last.mine === mine
        ? last
        : { actor: act.actor, mine, phrases: [], clauses: [], quoted: false };
    if (run !== last) runs.push(run);
    if (run.phrases.at(-1) !== said) {
      run.phrases.push(said);
      run.clauses.push(CLAUSED.includes(act.kind));
    }
    if (index === lastQuoted) run.quoted = true;
  }
  return runs;
}

/** An act without a person is wilco's own: a code rule's move or a sprint's end (code rules design, decision 6, option A: wilco stays visible). */
const WILCO = $localize`wilco`;

/** A customer's request that passed a due time, said by the newest `late` act (Customer Service design, "Late"): "DSP-234, Northwind’s request, is late for its first reply"; null when the row has none. Nobody did it, so it is no person's run. */
function lateOf(item: ForYouItem): string | null {
  const late = [...item.acts].reverse().find((act) => act.kind === 'late');
  if (!late) return null;
  const key = item.issue.key;
  const company = item.issue.customer;
  // The request is the sentence's strong part, as a person is in the others (Customer Service prototype, screen 14).
  const request = strong(
    company ? $localize`${company}:company:’s request` : $localize`a customer’s request`,
  );
  return late.target === 'solve'
    ? $localize`${key}:key:, ${request}:request:, is late to be solved`
    : $localize`${key}:key:, ${request}:request:, is late for its first reply`;
}

/** The row's reason: the acts oldest first, one run per person in a row, the runs joined by "; " and cut after three people; the newest comment's words after the run that holds them; the person's own token as "You …, over MCP". A late request is said after them. */
export function reasonOf(item: ForYouItem, me: string): ReasonPart[] {
  const runs = runsOf(item, me);
  const late = lateOf(item);
  const quote = item.quote?.text;
  const sentences = runs.slice(0, 3).map((run, index) => {
    // The read sent only the newest acts: the others are said once, at the end.
    const acts = joined(run.phrases, run.clauses, item.more && index === runs.length - 1);
    const said = run.mine
      ? $localize`${strong($localize`You`)}:you: ${acts}:acts:, over MCP`
      : `${strong(run.actor?.name ?? WILCO)} ${acts}`;
    return run.quoted && quote ? $localize`${said}:act:: “${quote}:quote:”` : said;
  });
  const sentence =
    [...sentences, ...(late === null ? [] : [late])].join('; ') +
    (runs.length > 3 ? $localize`; others changed it too` : '') +
    (late === null ? '' : '.');
  return parts(sentence);
}

/** An opened row whose mention still waits (design "Every sentence a person reads"): "Waiting on your answer since {time} · {X} mentioned you: “{q}”", told from the waiting mention alone, its words quoted when the quote is its comment's; null when nothing waits. `time` comes in as words. */
export function waitingOf(item: ForYouItem, me: string, time: string): ReasonPart[] | null {
  const waits = item.waits;
  if (!waits) return null;
  const asked = item.acts.filter(
    (act) => act.kind === 'mentioned' && act.actor?.id === waits.by.id && act.at === waits.since,
  );
  const said = reasonOf(
    {
      ...item,
      acts:
        asked.length > 0
          ? asked.slice(-1)
          : [{ kind: 'mentioned', actor: waits.by, viaMcp: false, at: waits.since }],
      more: false,
      quote: item.quote?.commentId === waits.commentId ? item.quote : null,
    },
    me,
  );
  return [{ text: $localize`Waiting on your answer since ${time}:time: · ` }, ...said];
}

/** Whether a row of a view's read says its foot line, and N stops at it (For you design, "The foot line on the work"; where the design is silent, the prototype's rule): not opened since its newest act, or a mention still waits on the person. */
export const footsIt = (item: ForYouItem): boolean => !item.opened || item.waits !== null;

/** A time on the foot line: the clock today ("08:52"), else the app's relative words, which a service cannot draw and the caller passes in (`relative`: "yesterday", "Fri 27 Nov"). */
function clockOrDay(iso: string, now: Date, relative: (at: Date) => string): string {
  const at = new Date(iso);
  if (at.toDateString() !== now.toDateString()) return relative(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** The foot line on the work (design "The foot line on the work"): the newest run's verb phrase capitalised, then "· {X} · {time}" ("Mentioned you · Piotr · 08:52"); the person's own token "You moved it to Review and commented, over MCP · 07:30"; once opened, a mention still waiting "Waiting on your answer since 08:52 · Piotr". The phrase is strong. The time as the For you row says a wait: the clock today, else `relative`'s words. */
export function footOf(
  item: ForYouItem,
  me: string,
  now: Date,
  relative: (at: Date) => string,
): ReasonPart[] {
  if (item.waits && item.opened) {
    const since = clockOrDay(item.waits.since, now, relative);
    return parts(
      $localize`${strong($localize`Waiting on your answer since ${since}:time:`)}:waiting: · ${item.waits.by.name}:person:`,
    );
  }
  const run = runsOf(item, me).at(-1);
  const late = lateOf(item);
  if (!run)
    return late === null ? [] : parts(`${strong(late)} · ${clockOrDay(item.at, now, relative)}`);
  const time = clockOrDay(item.at, now, relative);
  const acts = joined(run.phrases, run.clauses, false);
  if (run.mine)
    return parts($localize`${strong($localize`You ${acts}:acts:, over MCP`)}:act: · ${time}:time:`);
  const lead = acts.charAt(0).toLocaleUpperCase() + acts.slice(1);
  return parts(
    $localize`${strong(lead)}:act: · ${run.actor?.name ?? WILCO}:person: · ${time}:time:`,
  );
}

/** The face before the foot line: the waiting mention's author once opened, else the last actor's. */
export const footFaceOf = (item: ForYouItem): PersonRef | null =>
  item.waits && item.opened ? item.waits.by : faceOf(item);

/** N past the last foot line of a view (design "N, Next for you"), with the toast's Open to For you. */
export const nothingElse = $localize`Nothing else needs you here.`;

/** "Next for you" in the command menu on the board, the issue list, the backlog and Ideas, the same as N there; `run` is told the element that had focus before the menu. */
export function nextForYouVerb(run: (from: HTMLElement | null) => void): CommandVerb {
  return {
    id: 'next-for-you',
    label: $localize`Next for you`,
    synonyms: [],
    icon: 'for-you',
    keys: 'N',
    open: ({ returnTo }) => run(returnTo),
  };
}

/** N and "Next for you": the next key of `order` after `from` whose row has a foot line, or null past the last. `from` null (nothing focused or open) starts at the top. */
export function nextFor(
  order: readonly string[],
  lines: ReadonlyMap<string, ForYouItem>,
  from: string | null,
): string | null {
  const at = from === null ? -1 : order.indexOf(from);
  return (
    order.slice(at + 1).find((key) => {
      const item = lines.get(key);
      return item !== undefined && footsIt(item);
    }) ?? null
  );
}

/** The face before the reason: the last actor's. */
export const faceOf = (item: ForYouItem): PersonRef | null => item.acts.at(-1)?.actor ?? null;

/** What the person did during the visit, in place of the row's reason (drawn from delivery 2b on). */
export function actedLine(
  act:
    | { kind: 'commented'; time: string }
    | { kind: 'sent'; time: string; status: string }
    | { kind: 'changed'; time: string },
): string {
  switch (act.kind) {
    case 'commented':
      return $localize`You commented at ${act.time}:time:`;
    case 'sent':
      return $localize`You sent it to ${act.status}:status: at ${act.time}:time:`;
    case 'changed':
      return $localize`You changed it at ${act.time}:time:`;
  }
}

/** "Nothing to answer" (design, "Toasts" and "After P acts during the visit"): the button's words, the toast, the command row and the row's line after it. */
export const releaseWords = {
  button: $localize`Nothing to answer`,
  toast: (key: string) => $localize`Nothing to answer on ${key}:key:.`,
  command: (key: string) => $localize`Nothing to answer on ${key}:key:`,
  line: (time: string) => $localize`You said there was nothing to answer at ${time}:time:`,
};

/** The toast after F or the follow toggle, and after its Undo (For you design, "Toasts"); here, so the issue's follow line and For you's page say it in the same words. */
export const followSaid = (key: string, following: boolean): string =>
  following ? $localize`You follow ${key}:key:.` : $localize`You no longer follow ${key}:key:.`;

/** A row's line in place of its reason after F on it (For you design, "After P acts during the visit"). */
export const followedLine = (following: boolean): string =>
  following ? $localize`You follow it again` : $localize`You stopped following it`;

/** The page's own sentences (the desk's of the 2026-12-21 For you home design). The calm stage keeps its heading "Nothing needs you". */
export const forYouWords = {
  title: $localize`For you`,
  lead: $localize`What needs you, your work, and what is coming`,
  firstLook: $localize`This is your first look.`,
  needs: $localize`Needs you`,
  follow: $localize`Moved on what you follow`,
  nothing: $localize`Nothing new since your last look.`,
  nothingYet: $localize`Nothing needs you.`,
  caption: $localize`What needs you and your work`,
  columns: {
    status: $localize`Status`,
    issue: $localize`Issue`,
    where: $localize`Where it stands`,
    plan: $localize`Plan`,
    when: $localize`Last move`,
  },
  groups: {
    progress: $localize`In progress`,
    next: $localize`Next`,
    waiting: $localize`Waiting on someone else`,
    blocked: $localize`Blocked`,
    done: $localize`Done lately`,
  },
  showAll: $localize`Show all your next work`,
  olderWork: $localize`More is in each project's Issues.`,
  coming: $localize`Coming`,
  yoursNotDone: $localize`Yours not done:`,
  andOthers: $localize`and others`,
  older: $localize`Older moves are in each issue's Activity.`,
  failed: $localize`For you could not be loaded.`,
  undo: $localize`Undo`,
  notChanged: $localize`Your change was not saved. Try again.`,
};

/** Where an issue of mine stands (2026-12-21 For you home design, "Where it stands"): one fact, in the words the MCP text uses. `movedAt` is the move back's time in words (`sentenceTime`), "on Thu 17 Dec" or "yesterday". */
export function standsLine(
  stands: ForYouStands,
  movedAt: { words: string; on: boolean } | null,
): string {
  switch (stands.kind) {
    case 'blocked': {
      const { key, status, assignee } = stands.blocker;
      const said = assignee
        ? $localize`Blocked by ${key}:key:, ${status}:status: with ${assignee.name}:person:`
        : $localize`Blocked by ${key}:key:, ${status}:status:, nobody has it`;
      return stands.more ? $localize`${said}:fact: and other issues` : said;
    }
    case 'review': {
      const [a, b] = stands.reviewers.map((reviewer) => reviewer.name);
      const n = stands.number;
      if (a === undefined) return $localize`#${n}:number: waits for a review`;
      if (b === undefined) return $localize`#${n}:number: waits for ${a}:person:’s review`;
      return stands.reviewers.length === 2
        ? $localize`#${n}:number: waits for ${a}:person:’s and ${b}:other:’s review`
        : $localize`#${n}:number: waits for ${a}:person:’s review and others’`;
    }
    case 'customer':
      return $localize`${stands.company}:company:’s turn`;
    case 'built': {
      const { project, key, assignee } = stands;
      const said = assignee
        ? $localize`In ${project}:project:: ${assignee.name}:person: has ${key}:key:`
        : $localize`In ${project}:project:: ${key}:key:, nobody has it yet`;
      return stands.more ? $localize`${said}:fact:, and other work` : said;
    }
    case 'no_pull_request':
      return $localize`No pull request yet`;
    case 'moved_back': {
      const name = stands.by.name;
      const when = movedAt?.words ?? '';
      return movedAt?.on
        ? $localize`Moved back by ${name}:person: on ${when}:day:`
        : $localize`Moved back by ${name}:person: ${when}:time:`;
    }
  }
}

/** A request's due time as the desk says it: a time, never a duration, since the page is not read again during a visit (design call 10). `when` comes in as words ("13:00", "Tue 14:00"). */
export interface RequestDue {
  target: 'reply' | 'solve';
  when: string;
  late: boolean;
}

/** "Reply by 13:00", "Solve by Tue 14:00"; once passed "Reply late", "Solve late". */
export function requestBig(due: RequestDue): string {
  if (due.late) return due.target === 'reply' ? $localize`Reply late` : $localize`Solve late`;
  return due.target === 'reply'
    ? $localize`Reply by ${due.when}:when:`
    : $localize`Solve by ${due.when}:when:`;
}

/** The Plan column: the open sprint, the release and a request's due time, joined with " · " ("Sprint 2 · 1.1"); null when nothing holds the issue. */
export function planLine(plan: ForYouPlan, due: RequestDue | null): string | null {
  const parts = [plan.sprint, plan.release, due && requestBig(due)].filter(
    (part): part is string => !!part,
  );
  return parts.length === 0 ? null : parts.join(' · ');
}

/** A sprint's big line in the strip: "Began today" on its first day, "Last day" on its last, "No working day left" when only weekend days remain, else the working days left. `left` from `daysLeft`. */
export function sprintBig(sprint: ComingSprint, left: number): string {
  if (sprint.startDate === sprint.today) return $localize`Began today`;
  if (sprint.endDate === sprint.today) return $localize`Last day`;
  if (left === 0) return $localize`No working day left`;
  return left === 1 ? $localize`1 working day left` : $localize`${left}:count: working days left`;
}

/** Under a sprint's meter: "Ends Sun 27 Dec" (`day` from `formatDay`). */
export const endsLine = (day: string): string => $localize`Ends ${day}:day:`;

/** A release's big line: `ahead` calendar days from the viewer's day to its target; "Due today", "Due tomorrow", the long weekday within six days, the app's day further, "Was due Thu 17 Dec" once passed. */
export function releaseBig(ahead: number, weekday: string, day: string): string {
  if (ahead < 0) return $localize`Was due ${day}:day:`;
  if (ahead === 0) return $localize`Due today`;
  if (ahead === 1) return $localize`Due tomorrow`;
  return ahead <= 6 ? $localize`Due ${weekday}:weekday:` : $localize`Due ${day}:day:`;
}

/** Under a release's big line: its day, and before which running sprint of its project it is due. */
export const releaseUnder = (day: string, beforeSprint: string | null): string =>
  beforeSprint === null ? day : $localize`${day}:day:, before ${beforeSprint}:sprint: ends`;
