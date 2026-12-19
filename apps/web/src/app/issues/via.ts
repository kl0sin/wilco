import type { Via } from '@wilco/contracts';

/** The channel words of a history row and a comment row (comments plan decision 16: one map). A leaf module, so `activity-list.ts` (which re-exports it) and `comment-entry.ts` do not import each other. */
export const VIA: Record<Via, string> = {
  web: $localize`web`,
  api: $localize`API`,
  mcp: $localize`over MCP`,
  email: $localize`by email`,
  form: $localize`through the form`,
  automation: $localize`automation`,
  import: $localize`imported`,
  portal: $localize`through support`,
};
