import { describe, expect, test } from "vitest";

import { averagePercent, parseScore } from "./gradebook";

describe("parseScore (what a teacher types into a cell)", () => {
  test.each([
    ["18", "18"],
    ["18.5", "18.5"],
    ["18.50", "18.50"],
    [" 7 ", "7"],
    ["0", "0"],
    ["20", "20"],
  ])("%j is a score", (input, value) => {
    expect(parseScore(input, 20)).toEqual({ kind: "score", value });
  });

  test("an empty cell means clear the grade", () => {
    expect(parseScore("", 20)).toEqual({ kind: "clear" });
    expect(parseScore("   ", 20)).toEqual({ kind: "clear" });
  });

  test.each([
    ["21", "Enter a score from 0 to 20."],
    ["-1", "Enter a score from 0 to 20."],
    ["abc", "Enter a score from 0 to 20."],
    ["1e2", "Enter a score from 0 to 20."],
    ["12.345", "Use at most 2 decimal places."],
  ])("%j is rejected with a message", (input, message) => {
    expect(parseScore(input, 20)).toEqual({ kind: "invalid", message });
  });
});

describe("averagePercent", () => {
  test("averages each score as a share of its own maximum", () => {
    // 15/20 = 75%, 45/50 = 90% → 82.5%, not (15+45)/(20+50) = 85.7%: each
    // assessment counts equally, whatever its point scale.
    expect(averagePercent([{ score: "15", max: "20" }, { score: "45", max: "50" }])).toBeCloseTo(82.5);
  });

  test("ungraded cells are left out, not counted as zero", () => {
    expect(averagePercent([{ score: "15", max: "20" }, { score: null, max: "50" }])).toBeCloseTo(75);
  });

  test("nothing graded has no average", () => {
    expect(averagePercent([{ score: null, max: "20" }])).toBeNull();
    expect(averagePercent([])).toBeNull();
  });
});
