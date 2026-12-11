/** An environment's branch pattern against a branch name: `*` stands for any characters but `/` (design, "Reached an environment"); everything else is itself. */
export function branchMatches(pattern: string, name: string): boolean {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${source}$`).test(name);
}
