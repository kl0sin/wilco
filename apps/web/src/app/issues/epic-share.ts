/** An epic's share done and in progress, in whole percent (epics design, "Shares, exactly"): floored, a share above zero never 0 %, and so 100 % only when every issue is done. Null with no issues. Drawn as a bar and words, never as counts. The one rule lives in the contracts (`ideas-view.ts`), so the epic page, the Ideas board and MCP share it. */
export { shareOf, type Share } from '@wilco/contracts';

/** The share's words, one copy in the share bar part. */
export { NO_ISSUES_YET, doneWords, shareWords } from '../ui/molecules/share-bar';
