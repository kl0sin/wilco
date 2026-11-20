import { type ProjectDetail, prioritySchema, sizeSchema } from '@wilco/contracts';
import { apiError } from '../http/api-error.js';

// Control and format characters (bidi controls and zero-width characters among them) and lone surrogates.
const UNSHOWABLE = /[\p{Cc}\p{Cf}\p{Cs}]/gu;

// What a client calls itself, as history keeps it: control and format characters (bidi controls and zero-width characters included) and lone surrogates removed, trimmed, at most 100 code points; nothing left is null. Untrusted: shown as a detail only.
export function cleanClientName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = Array.from(value.replace(UNSHOWABLE, '').trim()).slice(0, 100).join('');
  return clean === '' ? null : clean;
}

export const SLICE = 10_000;
// A cut is looked for within the last LOOK_BACK characters of a slice: a blank line first, then a line break.
const LOOK_BACK = 1_000;
const OFFSET = /^(0|[1-9][0-9]{0,7})$/;

const invalidCursor = () => apiError(400, 'invalid_cursor', 'The cursor is not valid.');
const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

// The offset a cursor of this function names: base64url of a decimal integer inside the text, never between the two halves of a surrogate pair. Anything else is refused.
function offsetOf(text: string, cursor: string): number {
  const decoded = Buffer.from(cursor, 'base64url').toString();
  if (!OFFSET.test(decoded) || Buffer.from(decoded).toString('base64url') !== cursor)
    throw invalidCursor();
  const offset = Number(decoded);
  if (offset > text.length || isLowSurrogate(text.charCodeAt(offset))) throw invalidCursor();
  return offset;
}

// At most SLICE characters of `text` from the cursor's offset (decision 14 of this plan), and the cursor of the rest or null. A cursor that is not one this function made, or points past the text, throws apiError(400, 'invalid_cursor', 'The cursor is not valid.').
export function sliceText(text: string, cursor?: string): { text: string; next: string | null } {
  const offset = cursor === undefined ? 0 : offsetOf(text, cursor);
  if (text.length - offset <= SLICE) return { text: text.slice(offset), next: null };
  const slice = text.slice(offset, offset + SLICE);
  const blank = slice.lastIndexOf('\n\n');
  const line = slice.lastIndexOf('\n');
  let cut = blank >= SLICE - LOOK_BACK ? blank + 2 : line >= SLICE - LOOK_BACK ? line + 1 : SLICE;
  if (isHighSurrogate(slice.charCodeAt(cut - 1))) cut -= 1;
  return {
    text: slice.slice(0, cut),
    next: Buffer.from(String(offset + cut)).toString('base64url'),
  };
}

// One line per project, its key first: `FLT  Fleet: <description>`.
export function projectLines(
  projects: readonly { key: string; name: string; description: string | null }[],
): string {
  if (projects.length === 0) return 'No projects you can see.';
  return projects
    .map(({ key, name, description }) => `${key}  ${name}${description ? `: ${description}` : ''}`)
    .join('\n');
}

// A project's schema as the model reads it: types, statuses with their category and resolutions, moves, priorities and sizes.
export function schemaLines(project: ProjectDetail): string {
  const names = new Map(project.statuses.map((status) => [status.id, status.name]));
  const { transitions } = project;
  const anyToAny =
    transitions.length > 0 &&
    transitions.every((transition) => transition.fromStatusId === null) &&
    new Set(transitions.map((transition) => transition.toStatusId)).size ===
      project.statuses.length;
  const moves = anyToAny
    ? ['Moves: from any status to any other']
    : [
        'Moves:',
        ...transitions.map(
          ({ fromStatusId, toStatusId }) =>
            `${fromStatusId === null ? 'Any status' : names.get(fromStatusId)} → ${names.get(toStatusId)}`,
        ),
      ];
  return [
    `${project.name} (${project.key})`,
    `Types: ${project.types.map(({ name, level }) => (level === 'epic' ? `${name} (epic)` : name)).join(', ')}`,
    `Statuses: ${project.statuses
      .map(({ name, category, resolutions }) =>
        resolutions.length > 0
          ? `${name} (${category}; resolutions: ${resolutions.join(', ')})`
          : `${name} (${category})`,
      )
      .join(', ')}`,
    ...moves,
    `Priorities: ${prioritySchema.options.join(', ')}`,
    `Sizes: ${sizeSchema.options.join(', ')}`,
  ].join('\n');
}

// One line per person, `Anna K.  <id>`, or that nobody matched.
export function personLines(users: readonly { id: string; name: string }[], query: string): string {
  if (users.length === 0) return `Nobody matches "${query}".`;
  return users.map(({ id, name }) => `${name}  ${id}`).join('\n');
}
