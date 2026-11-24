/**
 * The one way out for a description's line endings (review fix round 2, cause 1). A description may hold CRLF, LF or CR endings, or a mix, and every writer works on LF (the editor's save, the Markdown source text area, and the plain text area, which a browser always hands back with LF). `restoreEndings` gives every line that is still there its own ending back, and a new line the description's own ending when all its endings are one kind (else LF). Nothing changed gives the original string back.
 */

/** The text with LF line endings, as the writers work on it. */
export const toLF = (text: string): string => text.replace(/\r\n?/g, '\n');

/** Each line ending of a text, in order. */
const endingsOf = (text: string): string[] => text.match(/\r\n|\r|\n/g) ?? [];

/** Most line pairs compared by the longest common subsequence; past this the lines between are matched greedily. */
const MOST_CELLS = 4e6;

/** For each line of `now`, the index of the same line in `before`, or -1: the common start and end, then the longest common subsequence of what lies between (greedy when that is very long). */
function matchLines(before: readonly string[], now: readonly string[]): number[] {
  const out = new Array<number>(now.length).fill(-1);
  let start = 0;
  while (start < before.length && start < now.length && before[start] === now[start]) {
    out[start] = start;
    start++;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < now.length - start &&
    before[before.length - 1 - end] === now[now.length - 1 - end]
  ) {
    out[now.length - 1 - end] = before.length - 1 - end;
    end++;
  }
  const n = before.length - start - end;
  const m = now.length - start - end;
  if (n === 0 || m === 0) return out;
  if (n * m > MOST_CELLS) {
    // ponytail: greedy on very long middles (two far-apart edits in a long description); a moved line may then take a fresh ending.
    const where = new Map<string, number[]>();
    for (let i = start; i < start + n; i++) {
      const list = where.get(before[i]!);
      if (list) list.push(i);
      else where.set(before[i]!, [i]);
    }
    const cursor = new Map<string, number>();
    let from = start;
    for (let j = start; j < start + m; j++) {
      const list = where.get(now[j]!);
      if (!list) continue;
      let k = cursor.get(now[j]!) ?? 0;
      while (k < list.length && list[k]! < from) k++;
      cursor.set(now[j]!, k);
      if (k < list.length) {
        out[j] = list[k]!;
        from = list[k]! + 1;
      }
    }
    return out;
  }
  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * width + j] =
        before[start + i] === now[start + j]
          ? (dp[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (before[start + i] === now[start + j]) {
      out[start + j] = start + i;
      i++;
      j++;
    } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0)) i++;
    else j++;
  }
  return out;
}

/** `edited` (LF) with every line that was in `original` given back its own ending, and new lines the description's ending when it has one kind. */
export function restoreEndings(original: string, edited: string): string {
  const flat = toLF(original);
  if (edited === flat) return original;
  const endings = endingsOf(original);
  const kinds = new Set(endings);
  const fresh = kinds.size === 1 ? endings[0]! : '\n';
  if (!endings.length || (kinds.size === 1 && fresh === '\n')) return edited;
  const before = flat.split('\n');
  const now = edited.split('\n');
  const matched = matchLines(before, now);
  let out = '';
  for (let j = 0; j < now.length; j++) {
    out += now[j];
    if (j === now.length - 1) break;
    // A line that was there keeps its own ending (when it had one); a new line takes the ending before the next line that was there, else the fresh one.
    const next = matched[j + 1] ?? -1;
    const was = matched[j] ?? -1;
    const own = was >= 0 ? endings[was] : undefined;
    out += own ?? (next > 0 ? (endings[next - 1] ?? fresh) : fresh);
  }
  return out;
}
