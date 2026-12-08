"use client";

import { useMemo, useState } from "react";
import {
  formatHebrewDate,
  gregorianToHebrew,
  hebrewDayLetters,
  hebrewMonthsForYear,
  hebrewToGregorian,
  hebrewYearLetters,
  parseHebrewYearInput,
  type HebrewBirthDate
} from "@/lib/hebrew-civil-date";

export type DualDateValue = {
  gregorianDate: string;
  hebrewDay: number;
  hebrewMonth: number;
  hebrewYear: number;
  label: string;
};

type Source = "gregorian" | "hebrew";

function toLabel(g: string, h: HebrewBirthDate | null) {
  if (h && h.year > 0 && h.month > 0 && h.day > 0) return formatHebrewDate(h);
  return g;
}

export function MemorialDualDate({
  label,
  value,
  onChange
}: {
  label: string;
  value: DualDateValue;
  onChange: (next: DualDateValue) => void;
}) {
  const [source, setSource] = useState<Source>(value.gregorianDate ? "gregorian" : "hebrew");
  const months = useMemo(() => hebrewMonthsForYear(value.hebrewYear || null), [value.hebrewYear]);
  const [yearDraft, setYearDraft] = useState<string | null>(null);
  const yearShown = yearDraft ?? (value.hebrewYear > 0 ? hebrewYearLetters(value.hebrewYear) : "");

  function applyGregorian(iso: string) {
    const h = gregorianToHebrew(iso, false);
    onChange({
      gregorianDate: iso,
      hebrewDay: h?.day ?? 0,
      hebrewMonth: h?.month ?? 0,
      hebrewYear: h?.year ?? 0,
      label: toLabel(iso, h)
    });
  }

  function applyHebrew(partial: Partial<HebrewBirthDate>) {
    const next: HebrewBirthDate = {
      day: partial.day ?? value.hebrewDay,
      month: partial.month ?? value.hebrewMonth,
      year: partial.year ?? value.hebrewYear
    };
    const g = next.day > 0 && next.month > 0 && next.year > 0 ? hebrewToGregorian(next, false) : null;
    onChange({
      gregorianDate: g ?? "",
      hebrewDay: next.day,
      hebrewMonth: next.month,
      hebrewYear: next.year,
      label: toLabel(g ?? "", next.day > 0 ? next : null)
    });
  }

  return (
    <div className="grid min-w-0 gap-2 overflow-hidden rounded-md border border-border p-3">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`rounded-md border px-3 py-1.5 text-sm ${source === "gregorian" ? "bg-muted font-semibold" : ""}`}
          onClick={() => setSource("gregorian")}
        >
          ממלאים לועזי
        </button>
        <button
          type="button"
          className={`rounded-md border px-3 py-1.5 text-sm ${source === "hebrew" ? "bg-muted font-semibold" : ""}`}
          onClick={() => setSource("hebrew")}
        >
          ממלאים עברי
        </button>
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,8.75rem)_minmax(0,1fr)] gap-2">
        <label className="grid min-w-0 gap-1 text-sm">
          <span>תאריך לועזי</span>
          <input
            type="date"
            className="h-10 w-full min-w-0 max-w-full rounded-md border border-border bg-background px-1.5 text-sm"
            value={value.gregorianDate}
            readOnly={source !== "gregorian"}
            onChange={(e) => {
              setSource("gregorian");
              applyGregorian(e.target.value);
            }}
          />
        </label>
        <div className="grid min-w-0 grid-cols-3 gap-1.5">
          <label className="grid min-w-0 gap-1 text-sm">
            <span>יום</span>
            <select
              className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-1 text-sm"
              disabled={source !== "hebrew"}
              value={value.hebrewDay || ""}
              onChange={(e) => {
                setSource("hebrew");
                applyHebrew({ day: Number(e.target.value) || 0 });
              }}
            >
              <option value="">—</option>
              {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {hebrewDayLetters(d)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            <span>חודש</span>
            <select
              className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-1 text-sm"
              disabled={source !== "hebrew"}
              value={value.hebrewMonth || ""}
              onChange={(e) => {
                setSource("hebrew");
                applyHebrew({ month: Number(e.target.value) || 0 });
              }}
            >
              <option value="">—</option>
              {months.map((m) => (
                <option key={m.month} value={m.month}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            <span>שנה</span>
            <input
              className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-1 text-sm"
              disabled={source !== "hebrew"}
              value={yearShown}
              onChange={(e) => setYearDraft(e.target.value)}
              onBlur={() => {
                const parsed = parseHebrewYearInput(yearDraft ?? yearShown);
                setYearDraft(null);
                if (parsed) {
                  setSource("hebrew");
                  applyHebrew({ year: parsed });
                }
              }}
              placeholder="תשפ״ו"
            />
          </label>
        </div>
      </div>
      {value.label ? <p className="text-xs text-muted-foreground">לתצוגה: {value.label}</p> : null}
    </div>
  );
}
