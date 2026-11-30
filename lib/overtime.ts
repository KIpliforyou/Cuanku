import { OVERTIME_REMINDER_HOUR } from "./models";
import type { OvertimeEntry } from "./models";

export function totalOvertimeMinutes(entries: OvertimeEntry[], month: string): number {
  return entries
    .filter((entry) => entry.date.startsWith(`${month}-`))
    .reduce((total, entry) => total + entry.minutes, 0);
}

export function overtimeDayCount(entries: OvertimeEntry[], month: string): number {
  return entries.filter((entry) => entry.date.startsWith(`${month}-`)).length;
}

export function formatOvertimeMinutes(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}j ${minutes}m`;
  if (hours > 0) return `${hours}j`;
  return `${minutes}m`;
}

export function isOvertimeReminderDue(input: {
  enabled: boolean;
  hasEntryToday: boolean;
  tokyoHour: number;
}): boolean {
  return input.enabled && !input.hasEntryToday && input.tokyoHour >= OVERTIME_REMINDER_HOUR;
}

export function tokyoHourOf(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value;
  return hour === undefined ? 0 : Number(hour);
}
