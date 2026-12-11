import type { Who } from '../live/live-tags';

/** The note under a title or description being written when someone changes it meanwhile (live updates design, "Conflicts"): who, over what for an assistant, and what each way out does. The title's field saves on Enter and closes on Escape; the description's has Save and Cancel. */
export function editNote(field: 'title' | 'description', who: Who): string {
  const name = who.person.name;
  const client = who.client;
  if (field === 'title')
    return client
      ? $localize`${name}:name: changed the title over MCP · ${client}:client: while you were writing. Enter puts yours in its place; Escape shows theirs.`
      : $localize`${name}:name: changed the title while you were writing. Enter puts yours in its place; Escape shows theirs.`;
  return client
    ? $localize`${name}:name: changed the description over MCP · ${client}:client: while you were writing. Save puts yours in its place; Cancel shows theirs.`
    : $localize`${name}:name: changed the description while you were writing. Save puts yours in its place; Cancel shows theirs.`;
}
