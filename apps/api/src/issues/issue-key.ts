import { ISSUE_KEY } from '@wilco/contracts';

const MAX_NUMBER = 2_147_483_647; // `issue.number` is an integer

// `FLT-449` into its project key and number; null for a key that cannot exist.
export function parseIssueKey(key: string): { projectKey: string; number: number } | null {
  if (!ISSUE_KEY.test(key)) return null;
  const dash = key.lastIndexOf('-');
  const number = Number(key.slice(dash + 1));
  return number > MAX_NUMBER ? null : { projectKey: key.slice(0, dash), number };
}
