import type {
  PortalFile,
  PortalMe,
  PortalMessage,
  PortalProject,
  PortalRequest,
  PortalRequestRow,
  StatusCategory,
} from '@wilco/contracts';
import { httpsImage } from '../people/https-image.js';
import { portalState } from './request-clock.js';
import { writeUntilOf } from './request-reads.js';

// The portal's answers, each built from named columns (Customer Service design, "Allowlisted output"): never a spread row, never a team DTO. Every value a customer gets passes through one of these.

export type PortalFileRow = {
  id: string;
  name: string;
  kind: string;
  size: number | string | bigint;
};
export const toPortalFile = (row: PortalFileRow): PortalFile => ({
  id: row.id,
  name: row.name,
  kind: row.kind,
  size: Number(row.size),
});

export type PortalProjectRow = {
  id: string;
  name: string;
  public_name: string | null;
  info: string;
  support_hours: string;
  contact: string;
  link: string | null;
};
export const toPortalProject = (
  row: PortalProjectRow,
  kinds: { id: string; label: string; description: string }[],
): PortalProject => ({
  id: row.id,
  name: row.public_name ?? row.name,
  info: row.info,
  supportHours: row.support_hours,
  contact: row.contact,
  link: row.link,
  kinds: kinds.map((kind) => ({ id: kind.id, label: kind.label, description: kind.description })),
});

// What a request's state is read from: its status's category, its resolution, whether the team spoke last, whether its customer was told for its current Done and whether they wrote after it (solved-when-shipped design).
export type RequestStateRow = {
  category: string;
  resolution: string | null;
  waiting_since: Date | null;
  told: boolean;
  wrote_after_done: boolean;
};
export const stateOf = (row: RequestStateRow) =>
  portalState({
    category: row.category as StatusCategory,
    resolution: row.resolution,
    waitingSince: row.waiting_since,
    told: row.told,
    wroteAfterDone: row.wrote_after_done,
  });

// The company as its portal names it: whether the person shown (`viewer`) is its only one who can sign in, and up to three of the others by name, `more` when there are further ones. `people` are the company's active people in name order, at least five of them when it has that many.
export const toPortalCompany = (
  name: string,
  people: readonly { id: string; name: string }[],
  viewer: string | null,
): PortalMe['company'] => {
  const others = people.filter((person) => person.id !== viewer).map((person) => person.name);
  return { name, alone: others.length === 0, others: others.slice(0, 3), more: others.length > 3 };
};

export type PortalRowSource = RequestStateRow & {
  number: number;
  title: string;
  project_id: string;
  project_name: string;
  raised_by: string;
  raised_by_id: string;
  last_by: string;
  last_by_id: string;
  last_by_team: boolean;
  last_at: Date;
};
// `viewer`: the customer person the portal shows (the caller, or the person a preview shows), whose rows say "You".
export const toPortalRow = (row: PortalRowSource, viewer: string | null): PortalRequestRow => ({
  number: row.number,
  title: row.title,
  project: { id: row.project_id, name: row.project_name },
  raisedBy: row.raised_by,
  raisedByYou: row.raised_by_id === viewer,
  state: stateOf(row),
  lastBy: row.last_by,
  lastByYou: row.last_by_id === viewer,
  lastByTeam: row.last_by_team,
  lastAt: row.last_at.toISOString(),
});

export const toPortalMessage = (
  row: {
    id: string;
    author_id: string;
    name: string;
    image: string | null;
    team: boolean;
    at: Date;
    text: string;
    files: PortalFile[];
  },
  viewer: string | null,
): PortalMessage => ({
  id: row.id,
  by: {
    name: row.name,
    image: httpsImage(row.image),
    team: row.team,
    you: !row.team && row.author_id === viewer,
  },
  at: row.at.toISOString(),
  text: row.text,
  files: row.files,
});

// A request's head: the kind's label as the customer chose it (null once the product dropped it), the earlier request it follows, when the team fixed it while its customer waits for the fix (never what holds it), when its customer was told it is finished, while it is, until when they can still write on it, and whether a ship told it (never which release).
export type PortalRequestSource = RequestStateRow & {
  number: number;
  title: string;
  project_id: string;
  project_name: string;
  raised_by: string;
  requester_id: string | null;
  kind: string | null;
  follows: number | null;
  resolved_at: Date | null;
  told_at: Date | null;
  told_release_id: string | null;
  // The database's time of the read, and the zone the request's days are said in.
  now: Date;
  zone: string;
};
export const toPortalRequest = (
  row: PortalRequestSource,
  viewer: string | null,
  messages: PortalMessage[],
): PortalRequest => ({
  number: row.number,
  title: row.title,
  project: { id: row.project_id, name: row.project_name },
  raisedBy: row.raised_by,
  raisedByYou: row.requester_id !== null && row.requester_id === viewer,
  kind: row.kind,
  follows: row.follows,
  state: stateOf(row),
  finishedAt: row.told && row.told_at !== null ? row.told_at.toISOString() : null,
  fixedAt:
    row.category === 'done' && row.resolution === null && !row.told && row.resolved_at !== null
      ? row.resolved_at.toISOString()
      : null,
  closed: row.resolution !== null,
  writeUntil: writeUntilOf(row.told_at, row.told, row.now, row.zone),
  withUpdate: row.told && row.told_release_id !== null,
  messages,
});

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// `[label](/api/v1/attachments/<id>[/download|/thumb] "title")`, an image's `!` before it.
const FILE_LINK = new RegExp(
  String.raw`(!?)\[((?:\\.|[^\]\\])*)\]\(\/api\/v1\/attachments\/(${UUID})(?:\/(?:download|thumb))?(?:\s+"[^"]*")?\)`,
  'gi',
);

// A team reply's text as a customer reads it: a link to one of the reply's own files points at the portal's copy; any other file link (the description's, a note's) is its label alone, so it names no file the customer may not open.
export function replyText(text: string, files: ReadonlySet<string>): string {
  return text.replace(FILE_LINK, (_match, bang: string, label: string, id: string) =>
    files.has(id.toLowerCase())
      ? `${bang}[${label}](/api/v1/portal/files/${id.toLowerCase()})`
      : label,
  );
}
