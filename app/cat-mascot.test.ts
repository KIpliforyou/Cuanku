import { describe, expect, it } from "vitest";
import { catMoodFromBudget } from "./CatMascot";

describe("catMoodFromBudget", () => {
  it("uses the calm mood when a budget limit is not positive", () => {
    expect(catMoodFromBudget(0, 0)).toBe("idle");
    expect(catMoodFromBudget(100, -1)).toBe("idle");
  });

  it("shows a happy mood at or below eighty percent", () => {
    expect(catMoodFromBudget(0, 1000)).toBe("happy");
    expect(catMoodFromBudget(800, 1000)).toBe("happy");
  });

  it("stays calm near the limit and alerts at the limit", () => {
    expect(catMoodFromBudget(801, 1000)).toBe("idle");
    expect(catMoodFromBudget(1000, 1000)).toBe("alert");
  });
});
