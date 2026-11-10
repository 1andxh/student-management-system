/**
 * The pure parts of the gradebook grid, tested on their own
 * (gradebook.test.ts): turning what a teacher types into a score, and the
 * averages shown in the margins.
 */

export type ParsedScore =
  | { kind: "clear" }
  | { kind: "score"; value: string }
  | { kind: "invalid"; message: string };

/**
 * What a teacher typed into a cell. Empty means "clear this grade". The
 * value is kept as the typed string, not a float: scores are decimals on
 * the backend (Numeric), and 18.1 should arrive as "18.1", not
 * 18.100000000000001.
 */
export function parseScore(input: string, max: number): ParsedScore {
  const text = input.trim();
  if (text === "") return { kind: "clear" };
  if (!/^\d+(\.\d+)?$/.test(text) || Number(text) > max) {
    return { kind: "invalid", message: `Enter a score from 0 to ${formatMax(max)}.` };
  }
  if ((text.split(".")[1] ?? "").length > 2) {
    return { kind: "invalid", message: "Use at most 2 decimal places." };
  }
  return { kind: "score", value: text };
}

function formatMax(max: number): string {
  return Number.isInteger(max) ? String(max) : max.toFixed(2);
}

/**
 * Mean of each graded score as a share of its own maximum, as a percentage.
 * Each assessment counts equally whatever its point scale (a 20-point quiz
 * and a 50-point test weigh the same), and ungraded cells are left out
 * rather than counted as zero — "not marked yet" isn't "scored nothing".
 */
export function averagePercent(cells: { score: string | null; max: string }[]): number | null {
  const shares = cells
    .filter((cell): cell is { score: string; max: string } => cell.score !== null && Number(cell.max) > 0)
    .map((cell) => Number(cell.score) / Number(cell.max));
  if (shares.length === 0) return null;
  return (shares.reduce((sum, share) => sum + share, 0) / shares.length) * 100;
}
