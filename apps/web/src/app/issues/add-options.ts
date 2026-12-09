/** An empty list field's menu, for a person who may add its options, says where they are added (the owner's 0.1.1 list): a project's fields are the organisation's, defined by Owners and Admins under Organisation, Custom fields; an Ideas board's own fields under Columns on the Ideas list (no Columns below 640, none on an idea's page, so the list is named). */
export const ADD_ORGANISATION_OPTIONS = $localize`Nothing to choose from. Add options in Organisation › Custom fields.`;
export const ADD_BOARD_OPTIONS = $localize`Nothing to choose from. Add options under Columns on the Ideas list.`;

/** The line for an Ideas board field's empty menu, for a person on the board: its own fields under Columns; a field shared with another project the organisation's, to Owners and Admins (`mayDefine`); else nothing, the menu's plain line. */
export function boardOptionsLine(
  field: { shared?: boolean },
  mayDefine: boolean,
): string | undefined {
  if (!field.shared) return ADD_BOARD_OPTIONS;
  return mayDefine ? ADD_ORGANISATION_OPTIONS : undefined;
}
