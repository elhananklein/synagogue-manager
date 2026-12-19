import { getSedra, HDate, months } from "@hebcal/core";
import { addDaysIso, saturdayOnOrAfter } from "@/lib/aliyah-slots";
import {
  gregorianToHebrew,
  hebrewMonthLabel,
  hebrewMonthsForYear,
  hebrewToGregorian,
  hebrewYearLetters,
  isIsoDate,
  isValidHebrewDate,
  parseIsoDate
} from "@/lib/hebrew-civil-date";

export const TORAH_BOOKS = [
  { key: "bereshit", label: "בראשית", from: 1, to: 12 },
  { key: "shemot", label: "שמות", from: 13, to: 23 },
  { key: "vayikra", label: "ויקרא", from: 24, to: 33 },
  { key: "bamidbar", label: "במדבר", from: 34, to: 43 },
  { key: "devarim", label: "דברים", from: 44, to: 54 }
] as const;

export type TorahBookKey = (typeof TORAH_BOOKS)[number]["key"];

export function isTorahBookKey(value: string): value is TorahBookKey {
  return TORAH_BOOKS.some((book) => book.key === value);
}

export type BulkRange =
  | { type: "year"; hebrewYear: number }
  | { type: "hebrewMonth"; hebrewYear: number; month: number }
  | { type: "sefer"; hebrewYear: number; sefer: TorahBookKey };

export const BULK_MAX_DATES = 60;

export function parseBulkRange(raw: unknown): BulkRange | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const hebrewYear = Number(row.hebrewYear);
  if (!Number.isInteger(hebrewYear) || hebrewYear < 5700 || hebrewYear > 5900) return null;
  if (row.type === "year") return { type: "year", hebrewYear };
  if (row.type === "hebrewMonth") {
    const month = Number(row.month);
    if (!Number.isInteger(month) || !isValidHebrewDate({ year: hebrewYear, month, day: 1 })) return null;
    return { type: "hebrewMonth", hebrewYear, month };
  }
  if (row.type === "sefer") {
    const sefer = String(row.sefer ?? "");
    if (!isTorahBookKey(sefer)) return null;
    return { type: "sefer", hebrewYear, sefer };
  }
  return null;
}

/** טווח תאריכים לועזי (כולל) של שנה/חודש עברי. */
function civilBounds(range: BulkRange): { from: string; until: string } | null {
  const year = range.hebrewYear;
  if (range.type === "hebrewMonth") {
    const days = new HDate(1, range.month, year).daysInMonth();
    const from = hebrewToGregorian({ year, month: range.month, day: 1 }, false);
    const until = hebrewToGregorian({ year, month: range.month, day: days }, false);
    return from && until ? { from, until } : null;
  }
  const from = hebrewToGregorian({ year, month: months.TISHREI, day: 1 }, false);
  const until = hebrewToGregorian({ year, month: months.ELUL, day: 29 }, false);
  return from && until ? { from, until } : null;
}

/** ספר התורה של שבת (null אם זו שבת חג שאין בה פרשת שבוע). */
export function shabbatBookKey(iso: string): TorahBookKey | null {
  const parsed = parseIsoDate(iso);
  if (!parsed || !isIsoDate(iso)) return null;
  try {
    const hd = new HDate(new Date(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0, 0));
    const lookup = getSedra(hd.getFullYear(), true).lookup(hd);
    if (lookup.chag) return null;
    const num = Array.isArray(lookup.num) ? lookup.num[0] : lookup.num;
    if (typeof num !== "number") return null;
    return TORAH_BOOKS.find((book) => num >= book.from && num <= book.to)?.key ?? null;
  } catch {
    return null;
  }
}

export function listBulkShabbatDates(range: BulkRange): string[] {
  const bounds = civilBounds(range);
  if (!bounds) return [];
  const out: string[] = [];
  for (let iso = saturdayOnOrAfter(bounds.from); iso <= bounds.until; iso = addDaysIso(iso, 7)) {
    if (range.type === "sefer" && shabbatBookKey(iso) !== range.sefer) continue;
    out.push(iso);
  }
  return out;
}

export function hebrewYearOfIso(iso: string) {
  return gregorianToHebrew(iso, false)?.year ?? null;
}

export type BulkYearOption = {
  year: number;
  label: string;
  months: Array<{ month: number; label: string }>;
};

/** שנה עברית נוכחית + הבאה, עם חודשים (אדר א׳/ב׳ בשנה מעוברת). */
export function bulkYearOptions(todayIso: string): BulkYearOption[] {
  const current = hebrewYearOfIso(todayIso);
  if (!current) return [];
  return [current, current + 1].map((year) => ({
    year,
    label: `שנת ${hebrewYearLetters(year)}`,
    months: hebrewMonthsForYear(year).map((item) => ({
      month: item.month,
      label: hebrewMonthLabel(item.month, year)
    }))
  }));
}
