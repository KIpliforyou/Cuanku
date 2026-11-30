import { describe, expect, it } from "vitest";
import {
  formatOvertimeMinutes,
  isOvertimeReminderDue,
  overtimeDayCount,
  tokyoHourOf,
  totalOvertimeMinutes,
} from "./overtime";
import type { OvertimeEntry } from "./models";

function makeEntry(date: string, minutes: number): OvertimeEntry {
  return {
    id: date,
    date,
    minutes,
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-11-30T00:00:00.000Z",
  };
}

describe("totalOvertimeMinutes", () => {
  it("sums only entries of the selected month", () => {
    const entries = [
      makeEntry("2026-10-31", 120),
      makeEntry("2026-11-02", 90),
      makeEntry("2026-11-03", 45),
      makeEntry("2026-12-01", 60),
    ];
    expect(totalOvertimeMinutes(entries, "2026-11")).toBe(135);
  });

  it("returns 0 when the month has no entries", () => {
    expect(totalOvertimeMinutes([makeEntry("2026-12-01", 60)], "2026-11")).toBe(0);
  });

  it("does not match a longer prefix like 2026-111", () => {
    expect(totalOvertimeMinutes(entriesFor("2026-11"), "2026-1")).toBe(0);
  });
});

function entriesFor(prefix: string): OvertimeEntry[] {
  return [makeEntry(`${prefix}-01`, 60)];
}

describe("overtimeDayCount", () => {
  it("counts recorded days in the month", () => {
    const entries = [makeEntry("2026-11-02", 90), makeEntry("2026-11-03", 45)];
    expect(overtimeDayCount(entries, "2026-11")).toBe(2);
  });
});

describe("formatOvertimeMinutes", () => {
  it("formats minutes only", () => {
    expect(formatOvertimeMinutes(45)).toBe("45m");
  });

  it("formats hours only", () => {
    expect(formatOvertimeMinutes(180)).toBe("3j");
  });

  it("formats hours and minutes", () => {
    expect(formatOvertimeMinutes(90)).toBe("1j 30m");
  });

  it("formats a full day", () => {
    expect(formatOvertimeMinutes(1440)).toBe("24j");
  });

  it("formats zero as 0m", () => {
    expect(formatOvertimeMinutes(0)).toBe("0m");
  });
});

describe("isOvertimeReminderDue", () => {
  it("is due after 21:00 when enabled and no entry today", () => {
    expect(
      isOvertimeReminderDue({ enabled: true, hasEntryToday: false, tokyoHour: 21 }),
    ).toBe(true);
    expect(
      isOvertimeReminderDue({ enabled: true, hasEntryToday: false, tokyoHour: 23 }),
    ).toBe(true);
  });

  it("is not due before 21:00", () => {
    expect(
      isOvertimeReminderDue({ enabled: true, hasEntryToday: false, tokyoHour: 20 }),
    ).toBe(false);
  });

  it("is not due when an entry exists today", () => {
    expect(
      isOvertimeReminderDue({ enabled: true, hasEntryToday: true, tokyoHour: 21 }),
    ).toBe(false);
  });

  it("is not due when the reminder is disabled", () => {
    expect(
      isOvertimeReminderDue({ enabled: false, hasEntryToday: false, tokyoHour: 21 }),
    ).toBe(false);
  });
});

describe("tokyoHourOf", () => {
  it("returns the hour in Tokyo time regardless of local timezone", () => {
    // 2026-11-30T13:00Z = 22:00 JST
    expect(tokyoHourOf(new Date("2026-11-30T13:00:00.000Z"))).toBe(22);
  });
});
