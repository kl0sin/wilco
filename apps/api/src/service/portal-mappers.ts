import type {
  PortalFile,
  PortalMessage,
  PortalProject,
  PortalRequestRow,
  StatusCategory,
} from '@wilco/contracts';
import { httpsImage } from '../people/https-image.js';
import { portalState } from './request-clock.js';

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

// What a request's state is read from: its status's category, its resolution and whether the team spoke last.
export type RequestStateRow = {
  category: string;
  resolution: string | null;
  waiting_since: Date | null;
};
export const stateOf = (row: RequestStateRow) =>
  portalState({
    category: row.category as StatusCategory,
    resolution: row.resolution,
    waitingSince: row.waiting_since,
  });

export type PortalRowSource = RequestStateRow & {
  number: number;
  title: string;
  project_id: string;
  project_name: string;
  raised_by: string;
  last_by: string;
  last_at: Date;
};
export const toPortalRow = (row: PortalRowSource): PortalRequestRow => ({
  number: row.number,
  title: row.title,
  project: { id: row.project_id, name: row.project_name },
  raisedBy: row.raised_by,
  state: stateOf(row),
  lastBy: row.last_by,
  lastAt: row.last_at.toISOString(),
});

export const toPortalMessage = (row: {
  id: string;
  name: string;
  image: string | null;
  team: boolean;
  at: Date;
  text: string;
  files: PortalFile[];
}): PortalMessage => ({
  id: row.id,
  by: { name: row.name, image: httpsImage(row.image), team: row.team },
  at: row.at.toISOString(),
  text: row.text,
  files: row.files,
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
