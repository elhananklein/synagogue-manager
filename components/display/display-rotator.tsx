"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, Fragment, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Flame, MoonStar, ChevronLeft } from "lucide-react";
import { AnalogClock } from "@/components/display/analog-clock";
import { LiveClock } from "@/components/display/live-clock";
import { DisplayBulletinScreen } from "@/components/display/display-bulletin-screen";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { DailyLearningLine } from "@/lib/hebcal";
import { isIsoDate, scheduleNowMinutes } from "@/lib/view-date";
import type { BulletinItem } from "@/lib/bulletin-board";
import type { DisplayPalette, DisplayStyle } from "@/lib/display-theme";
import { DEFAULT_DISPLAY_FONT, type DisplayFont } from "@/lib/display-font";
import { pickDisplayLiveFields, useDisplayLiveRefresh, useHalachicDayLiveRefresh } from "@/lib/display-live-refresh";
import { groupPrayersForDisplay, weekdayMinchaClockTimes, type PrayerDisplayGroupId } from "@/lib/prayer-display-groups";
import { groupShabbatScheduleByPeriod, type ShabbatScheduleRow } from "@/lib/shabbat-schedule-periods";
import { FAST_END_LABEL, FAST_START_LABEL, WEEKDAY_ONLY_COMPACT_TILES } from "@/lib/liturgical-additions";
import { NetzBoard, useNetzWindowOpen } from "@/components/display/netz-board";
import { LessonsScreenBoard } from "@/components/display/lessons-screen-board";
import { ChanukahScreenBoard } from "@/components/display/chanukah-screen-board";
import { MemorialBoard } from "@/components/display/memorial-board";
import { ServiceDutiesBoard } from "@/components/display/service-duties-board";
import { AllMinyanPrayersBoard } from "@/components/display/all-minyan-prayers-board";
import type { ServiceDutyDisplayItem } from "@/lib/service-duty-roles";
import type { AllMinyanPrayersBoardData } from "@/lib/all-minyan-prayers";
import { useHideMainPrayerTimes } from "@/hooks/use-hide-main-prayer-times";
import type { NetzPhase } from "@/lib/netz-board";
import type { LessonsScreenDay } from "@/lib/lessons-types";
import type { MemorialRecord } from "@/lib/memorial-types";

type ScreenKey =
  | "main"
  | "mainInfo"
  | "clock"
  | "omer"
  | "fast"
  | "halacha"
  | "dailyLearning"
  | "prayerTimes"
  | "shabbat"
  | "bulletin"
  | "fullSchedule"
  | "netz"
  | "lessons"
  | "chanukah"
  | "memorial"
  | "serviceDuties"
  | "allMinyanPrayers";

type RotatorScreen = {
  screenKey: ScreenKey;
  durationSeconds: number;
  enabled: boolean;
};

type PrayerSlot = {
  label: string;
  time: string;
  details: string;
  prayerType?: string;
};

type TimeSection = {
  title: string;
  items: Array<{ label: string; time: string; details?: string; kind: "zman" | "prayer" | "lesson" }>;
};

type Snapshot = {
  hebrewDate: string;
  gregorianDate: string;
  parasha: string;
  occasionGreeting?: string | null;
  chanukahText?: string | null;
  chanukahScreenTitle?: string | null;
  chanukahLitCandles?: number | null;
  occasionIsChag?: boolean;
  candleLighting: string | null;
  havdalah: string | null;
  dafYomi: string;
  zmanim: Array<{ label: string; time: string }>;
  zmanimSourceTimes?: Record<string, string>;
  halachicDayRollIso: string | null;
  chatzotIso?: string | null;
  rainText: string;
  blessingText: string;
  omerText: string | null;
  omerShortText?: string | null;
  amidahAdditionText: string | null;
  liturgicalTiles?: string[];
  fastName?: string | null;
  fastStart?: string | null;
  fastEnd?: string | null;
  haftarah?: { name: string | null; source: string; mincha?: string | null } | null;
};

/** Auto-scroll for "זמני היום ותפילות" — set here so deploys always pick up pace changes (inline beats stale CSS). */
const TIMES_LIST_SCROLL_DURATION_SEC = 120;
const TONIGHT_PRAYER_GRACE_MINUTES = 15;
const WEEKDAY_HE = ["יום ראשון", "יום שני", "יום שלישי", "יום רביעי", "יום חמישי", "יום שישי", "שבת"] as const;

/**
 * WoodSilver בלבד: כותרת יום|שעון|תאריך עברי במסגרת עגולה, תוספות+דף במסגרת עגולה, ללא רשימת זמני תפילה.
 * ל־false — חוזרים לכותרת הקלאסית (שם בית כנסת, נקודות, שעון) ולרשימת הזמנים גם ב־woodSilver.
 */
const ENABLE_WOOD_SILVER_REVOLUTION_LAYOUT = true;

function jerusalemMinutesOfIso(iso: string | null): number | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const local = new Date(date.toLocaleString("en-US", { timeZone: "Asia/Jerusalem" }));
  return local.getHours() * 60 + local.getMinutes();
}

function sortedSectionItemsWithMinutes(
  items: Array<{ label: string; time: string; details?: string; kind: "zman" | "prayer" | "lesson" }>
) {
  return items
    .map((row) => {
      const [h, m] = row.time.split(":").map(Number);
      return { ...row, totalMinutes: h * 60 + m };
    })
    .sort((a, b) => a.totalMinutes - b.totalMinutes);
}

/**
 * חלון של 10 קוביות ללוח זמנים (5 בכל שורה):
 * עד השקיעה — כל זמני היום (אם אין מקום, נעלמים הראשונים שעברו), ומשלימים מזמני מחר;
 * מהשקיעה — 5 האחרונים של היום בשורה העליונה, וזמני מחר בשורה התחתונה;
 * אחרי הזמן האחרון של היום — רק זמני מחר.
 */
function fullScheduleWindow<T extends { totalMinutes: number; dayOffset: number }>(
  rows: T[],
  nowMinutes: number,
  sunsetMinutes: number | null,
  windowSize = 10
): { visible: T[]; nextLocalIdx: number } {
  if (!rows.length) return { visible: [], nextLocalIdx: -1 };

  const today = rows.filter((row) => row.dayOffset === 0);
  const tomorrow = rows.filter((row) => row.dayOffset > 0);
  const pastCount = today.filter((row) => row.totalMinutes < nowMinutes).length;
  const afterSunset = sunsetMinutes !== null && nowMinutes >= sunsetMinutes;
  const keepToday = afterSunset ? Math.ceil(windowSize / 2) : windowSize;

  const todayShown =
    pastCount >= today.length ? [] : today.slice(Math.min(pastCount, Math.max(0, today.length - keepToday)));
  const visible = [...todayShown, ...tomorrow].slice(0, windowSize);
  const nextLocalIdx = visible.findIndex(
    (row) => row.dayOffset > 0 || row.totalMinutes >= nowMinutes
  );
  return { visible, nextLocalIdx };
}

type PrayerTimesGroupedRow = PrayerSlot & { totalMinutes: number; group: PrayerDisplayGroupId; tonight?: boolean };

function PrayerTimesGroupedRows({
  groups,
  nextHighlight
}: {
  groups: Array<{ group: PrayerDisplayGroupId; title: string; rows: PrayerTimesGroupedRow[] }>;
  nextHighlight: { label: string; time: string; tonight?: boolean } | null;
}) {
  return (
    <div className="display-prayer-times-groups">
      {groups.map(({ group, title, rows }) => (
          <div key={`${group}-${title}`} className="display-prayer-times-group">
          <div className="display-time-section-title">{title}</div>
          <div className="display-prayer-times-row-line" dir="rtl">
            {rows.map((item, idx) => {
              const isNext =
                nextHighlight !== null &&
                nextHighlight.label === item.label &&
                nextHighlight.time === item.time &&
                Boolean(nextHighlight.tonight) === Boolean(item.tonight);
              return (
                <div
                  key={`${group}-${item.label}-${item.time}-${idx}`}
                  data-next-anchor={isNext ? "true" : undefined}
                  className={cn(
                    "display-time-row display-time-row--prayer display-prayer-times-cell",
                    isNext && "display-time-row--next"
                  )}
                >
                  <div className="display-time-main display-prayer-times-time-main">
                    <span className="display-time-value-wrap">
                      <span
                        className={cn(
                          "display-time-value display-prayer-times-time-value",
                          isNext && "display-time-value--next"
                        )}
                      >
                        {item.time}
                      </span>
                    </span>
                  </div>
                  {item.details ? (
                    <div className="display-time-details display-prayer-times-cell-detail">{item.details}</div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function toHebrewNumber(num: number) {
  if (!Number.isInteger(num) || num <= 0) return "";
  const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
  const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
  const hundreds = ["", "ק", "ר", "ש", "ת"];

  let n = num;
  let out = "";

  while (n >= 400) {
    out += "ת";
    n -= 400;
  }
  if (n >= 100) {
    const h = Math.floor(n / 100);
    out += hundreds[h];
    n %= 100;
  }
  if (n === 15) return `${out}טו`;
  if (n === 16) return `${out}טז`;
  if (n >= 10) {
    const t = Math.floor(n / 10);
    out += tens[t];
    n %= 10;
  }
  if (n > 0) out += ones[n];
  return out;
}

/**
 * מקטין (ובאופציה גם מגדיל) את התוכן כדי שימלא את הגובה/רוחב הזמינים — ללא חיתוך.
 * קריטי לתצוגת קיר/טלוויזיה. כברירת מחדל רק מכווץ (scale<=1); עם grow גם מתרחב עד maxScale.
 */
function AutoFit({
  className,
  contentClassName,
  deps = [],
  grow = false,
  maxScale = 1.45,
  fillWidth = false,
  children
}: {
  className?: string;
  contentClassName?: string;
  deps?: unknown[];
  grow?: boolean;
  maxScale?: number;
  /** אחרי כיווץ לגובה — שומר רוחב מלא (בלי שוליים בצדדים). */
  fillWidth?: boolean;
  children: ReactNode;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const measure = () => {
      const availH = outer.clientHeight;
      const availW = outer.clientWidth;
      const needH = inner.offsetHeight;
      const needW = inner.offsetWidth;
      if (!availH || !availW || !needH || !needW) return;
      const fitted = fillWidth ? availH / needH : Math.min(availH / needH, availW / needW);
      const capped = grow ? Math.min(maxScale, fitted) : Math.min(1, fitted);
      const safe = Number.isFinite(capped) && capped > 0 ? capped : 1;
      setScale((prev) => (Math.abs(prev - safe) > 0.004 ? safe : prev));
    };

    measure();

    const ro = new ResizeObserver(() => measure());
    ro.observe(outer);
    ro.observe(inner);

    let cancelled = false;
    if (typeof document !== "undefined" && "fonts" in document) {
      (document as Document & { fonts: FontFaceSet }).fonts.ready
        .then(() => {
          if (!cancelled) measure();
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return (
    <div ref={outerRef} className={cn("display-autofit", className)}>
      <div
        ref={innerRef}
        className={cn("display-autofit-inner", contentClassName)}
        style={{
          ...(scale !== 1 ? { transform: `scale(${scale})` } : {}),
          ...(fillWidth && scale !== 1 ? { width: `${(100 / scale).toFixed(3)}%` } : {})
        }}
      >
        {children}
      </div>
    </div>
  );
}

function ShabbatPeriodBoard({
  rows,
  weekdayChag,
  isChag,
  isLastDay,
  isSaturday,
  scaleFont
}: {
  rows: ShabbatScheduleRow[];
  weekdayChag: boolean;
  isChag?: boolean;
  isLastDay?: boolean;
  isSaturday?: boolean;
  scaleFont?: boolean;
}) {
  const columns = groupShabbatScheduleByPeriod(rows, { weekdayChag, isChag, isLastDay, isSaturday });
  const ref = useRef<HTMLDivElement>(null);
  const maxRows = Math.max(1, ...columns.map((column) => column.rows.length));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lastTileH = 0;
    let lastFontPx = 0;
    let frame = 0;
    let extraPasses = 0;

    const apply = (fromObserver: boolean) => {
      const lists = [...el.querySelectorAll<HTMLElement>(".display-shabbat-period-list")];
      const listH = Math.max(0, ...lists.map((list) => list.clientHeight));
      if (!listH) return;
      const sample = lists[0];
      const gap = sample ? Number.parseFloat(getComputedStyle(sample).rowGap || getComputedStyle(sample).gap) || 10 : 10;
      const tileH = Math.max(72, Math.floor((listH - gap * Math.max(0, maxRows - 1)) / maxRows));
      const fontPx = scaleFont ? Math.round(Math.min(110, Math.max(36, tileH * 0.32))) : 0;
      const tileChanged = Math.abs(tileH - lastTileH) >= 2;
      const fontChanged = Boolean(scaleFont && Math.abs(fontPx - lastFontPx) >= 1);
      if (!tileChanged && !fontChanged) return;
      lastTileH = tileH;
      lastFontPx = fontPx;
      el.style.setProperty("--vb-shabbat-tile-h", `${tileH}px`);
      if (scaleFont) el.style.setProperty("--vb-shabbat-period-font", `${fontPx}px`);
      if (fromObserver) extraPasses = 0;
      if (fontChanged && extraPasses < 2) {
        extraPasses += 1;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => apply(false));
      }
    };

    apply(true);
    frame = requestAnimationFrame(() => apply(false));
    const box =
      el.closest(".display-shabbat-agenda-days") ??
      el.closest(".display-shabbat-fit") ??
      el.parentElement ??
      el;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      extraPasses = 0;
      frame = requestAnimationFrame(() => apply(true));
    });
    ro.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [maxRows, columns.length, scaleFont]);

  if (!columns.length) return null;

  return (
    <div
      ref={ref}
      className="display-shabbat-periods"
      data-cols={columns.length}
      style={
        {
          "--shabbat-period-cols": String(columns.length),
          "--vb-shabbat-period-rows": String(maxRows)
        } as CSSProperties
      }
    >
      {columns.map((column) => (
        <section key={column.id} className="display-shabbat-period">
          <h3 className="display-shabbat-period-title">{column.title}</h3>
          <div className="display-shabbat-period-list">
            {column.rows.map((row, index) => (
              <div className="display-shabbat-period-item" key={`${column.id}-${row.label}-${index}`}>
                <span className="display-shabbat-period-label">{row.label}</span>
                {row.time ? <span className="display-shabbat-period-time">{row.time}</span> : null}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

type WallShabbatAgendaDay = {
  day: 1 | 2 | 3;
  iso: string;
  title: string;
  weekdayChag: boolean;
  isChag: boolean;
  isSaturday: boolean;
  isLastDay: boolean;
  items: Array<{ itemTime: string | null; content: string }>;
};

const SHABBAT_DAY_HOLD_MS = 8000;
const SHABBAT_DAY_FADE_MS = 800;
type ShabbatDaySeqPhase = "hold" | "out" | "in";

function ShabbatDayPanel({ day, scaleFont }: { day: WallShabbatAgendaDay; scaleFont?: boolean }) {
  return (
    <>
      {day.title ? <p className="display-shabbat-day-title">{day.title}</p> : null}
      <ShabbatPeriodBoard
        scaleFont={scaleFont}
        weekdayChag={day.weekdayChag}
        isChag={day.isChag}
        isLastDay={day.isLastDay}
        isSaturday={day.isSaturday}
        rows={day.items.map((row) => ({
          label: row.content,
          time: row.itemTime ?? ""
        }))}
      />
    </>
  );
}

function ShabbatAgendaBoards({
  days,
  preferredDay,
  fallbackRows,
  fallbackWeekdayChag,
  fallbackIsChag,
  scaleFont
}: {
  days: WallShabbatAgendaDay[];
  preferredDay: 1 | 2 | 3;
  fallbackRows: ShabbatScheduleRow[];
  fallbackWeekdayChag: boolean;
  fallbackIsChag: boolean;
  scaleFont?: boolean;
}) {
  const filled = days.filter((day) => day.items.length);
  const filledKey = filled.map((day) => day.day).join(",");
  const preferredIndex = Math.max(
    0,
    filled.findIndex((day) => day.day === preferredDay)
  );
  const [index, setIndex] = useState(preferredIndex);
  const [phase, setPhase] = useState<ShabbatDaySeqPhase>("hold");

  useEffect(() => {
    setPhase("hold");
    setIndex(preferredIndex);
  }, [preferredIndex, filledKey]);

  useEffect(() => {
    if (filled.length <= 1) return;
    const reduceMotion =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cancelled = false;
    let timer = 0;

    const later = (fn: () => void, ms: number) => {
      timer = window.setTimeout(fn, ms);
    };

    const loop = () => {
      later(() => {
        if (cancelled) return;
        if (reduceMotion) {
          setIndex((current) => (current + 1) % filled.length);
          loop();
          return;
        }
        setPhase("out");
        later(() => {
          if (cancelled) return;
          setIndex((current) => (current + 1) % filled.length);
          setPhase("in");
          later(() => {
            if (cancelled) return;
            setPhase("hold");
            loop();
          }, SHABBAT_DAY_FADE_MS);
        }, SHABBAT_DAY_FADE_MS);
      }, SHABBAT_DAY_HOLD_MS);
    };

    loop();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filled.length, filledKey]);

  if (!filled.length) {
    return (
      <ShabbatPeriodBoard
        scaleFont={scaleFont}
        weekdayChag={fallbackWeekdayChag}
        isChag={fallbackIsChag}
        isLastDay
        isSaturday={!fallbackWeekdayChag}
        rows={fallbackRows}
      />
    );
  }

  return (
    <div className="display-shabbat-agenda-days display-shabbat-agenda-days--seq">
      {filled.map((day, dayIndex) => {
        const active = dayIndex === Math.min(index, filled.length - 1);
        return (
          <div
            key={day.day}
            className={cn(
              "display-shabbat-day-seq-pane",
              active && phase === "hold" && "display-shabbat-day-seq-pane--show",
              active && phase === "out" && "display-shabbat-day-seq-pane--show",
              active && phase === "out" && "display-shabbat-day-seq--out",
              active && phase === "in" && "display-shabbat-day-seq--in"
            )}
          >
            <ShabbatDayPanel day={day} scaleFont={scaleFont} />
          </div>
        );
      })}
    </div>
  );
}

const DAILY_LEARNING_SPLIT_AFTER = 8;

function DailyLearningRowList({ rows }: { rows: DailyLearningLine[] }) {
  return (
    <ul className="display-daily-learning-list">
      {rows.map((row) => (
        <li key={row.id} className="display-daily-learning-row">
          <span className="display-daily-learning-name">{row.title}</span>
          <span className="display-daily-learning-detail" dir="rtl">
            {row.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DisplayRotator({
  style,
  palette = "inkIvory",
  font: fontProp = DEFAULT_DISPLAY_FONT,
  synagogueId: synagogueIdProp,
  synagogueName: synagogueNameProp,
  minyanName: minyanNameProp,
  screens: screensProp,
  dailyLearning: dailyLearningProp,
  snapshot: snapshotProp,
  halacha: halachaProp,
  prayerSchedule: prayerScheduleProp,
  tonightPrayers: tonightPrayersProp = [],
  timeSections: timeSectionsProp,
  fullScheduleSections: fullScheduleSectionsProp = null,
  footerText: footerTextProp,
  scheduleTimesListMode: scheduleTimesListModeProp = "all",
  shabbat: shabbatProp = null,
  shabbatMevarchimText: shabbatMevarchimTextProp = null,
  bulletinItems: bulletinItemsProp = [],
  viewDate: viewDateProp,
  lessonsScreen: lessonsScreenProp = [],
  memorialsToday: memorialsTodayProp = [],
  serviceDuties: serviceDutiesProp = null,
  allMinyanPrayers: allMinyanPrayersProp = null,
  disableFullscreen = false,
  previewNetz = null
}: {
  style: DisplayStyle;
  palette?: DisplayPalette;
  font?: DisplayFont;
  synagogueId: string | null;
  synagogueName: string;
  minyanName: string | null;
  screens: RotatorScreen[];
  dailyLearning: DailyLearningLine[];
  snapshot: Snapshot;
  halacha: {
    title: string;
    text: string;
    source?: string;
    chapterNumber?: number;
    sectionNumber?: number;
    segments?: string[];
  } | null;
  prayerSchedule: PrayerSlot[];
  /** תפילות היום האזרחי אחרי שהקיר עבר ליום הבא (צאת הכוכבים) */
  tonightPrayers?: PrayerSlot[];
  timeSections: TimeSection[];
  /** מסך «לוח זמנים מלא» עם זמנים נפרדים. null = כמו timeSections */
  fullScheduleSections?: TimeSection[] | null;
  footerText?: string | null;
  /** "prayers_only" — רשימת תפילות בלבד, נכנסת במלואה ולכן ללא גלילה אוטומטית */
  scheduleTimesListMode?: "all" | "prayers_only";
  /** שבת מברכין להצגה במסך הראשי (שישי/שבת) */
  shabbatMevarchimText?: string | null;
  /** נתוני מסך שבת: פרשה, כניסה/יציאה, וזמני תפילות שבת (כולל מנחה ערב שבת) */
  shabbat?: {
    parasha: string;
    isChag?: boolean;
    isShabbatWeekend?: boolean;
    candleLighting: string | null;
    havdalah: string | null;
    candleLabel?: string;
    havdalahLabel?: string;
    prayers: Array<{ label: string; time: string }>;
    mevarchimText?: string | null;
    chanukahText?: string | null;
    agenda?: Array<{ itemTime: string | null; content: string }>;
    agendaDays?: WallShabbatAgendaDay[];
    erevIso?: string;
    preferredDay?: 1 | 2 | 3;
    haftarah?: { name: string | null; source: string; mincha?: string | null } | null;
  } | null;
  bulletinItems?: BulletinItem[];
  viewDate?: string;
  lessonsScreen?: LessonsScreenDay[];
  memorialsToday?: MemorialRecord[];
  serviceDuties?: { title: string; items: ServiceDutyDisplayItem[] } | null;
  allMinyanPrayers?: AllMinyanPrayersBoardData | null;
  /** תצוגת קיר לגבאי — בלי מסך מלא אוטומטי */
  disableFullscreen?: boolean;
  /** בדיקה ישירה: לפני הנץ או אחריו, בלי לחכות לחלון הזמן */
  previewNetz?: NetzPhase | null;
}) {
  const [live, setLive] = useState(() => ({
    synagogueId: synagogueIdProp,
    synagogueName: synagogueNameProp,
    minyanName: minyanNameProp,
    font: fontProp,
    screens: screensProp,
    dailyLearning: dailyLearningProp,
    snapshot: snapshotProp,
    halacha: halachaProp,
    prayerSchedule: prayerScheduleProp,
    tonightPrayers: tonightPrayersProp,
    timeSections: timeSectionsProp,
    fullScheduleSections: fullScheduleSectionsProp as TimeSection[] | null,
    footerText: footerTextProp ?? null,
    scheduleTimesListMode: scheduleTimesListModeProp,
    shabbat: shabbatProp,
    shabbatMevarchimText: shabbatMevarchimTextProp,
    bulletinItems: bulletinItemsProp,
    viewDate: viewDateProp,
    lessonsScreen: lessonsScreenProp,
    memorialsToday: memorialsTodayProp,
    serviceDuties: serviceDutiesProp,
    allMinyanPrayers: allMinyanPrayersProp
  }));
  const {
    synagogueId,
    synagogueName,
    minyanName,
    font,
    screens,
    dailyLearning,
    snapshot,
    halacha,
    prayerSchedule,
    tonightPrayers,
    timeSections,
    fullScheduleSections,
    footerText,
    scheduleTimesListMode,
    shabbat,
    shabbatMevarchimText,
    bulletinItems,
    viewDate,
    lessonsScreen,
    memorialsToday,
    serviceDuties,
    allMinyanPrayers
  } = live;

  const refreshLive = useDisplayLiveRefresh((view) => {
    try {
      setLive(pickDisplayLiveFields(view));
    } catch {
      /* ריענון רקע לא מפיל את המסך */
    }
  });
  useHalachicDayLiveRefresh(snapshot.halachicDayRollIso, refreshLive);
  const hideMainTimes = useHideMainPrayerTimes({
    shabbatScreenActive: Boolean(shabbat),
    viewIso: viewDate,
    chatzotIso: snapshot.chatzotIso
  });

  const netzConfigured = screens.some((s) => s.enabled && s.screenKey === "netz");
  const netzVisible = useNetzWindowOpen(previewNetz, netzConfigured, snapshot.zmanimSourceTimes);

  const enabledScreens = useMemo(() => {
    if (previewNetz) return [{ screenKey: "netz" as const, durationSeconds: 600, enabled: true }];
    return screens.filter((s) => {
      if (!s.enabled) return false;
      if (s.screenKey === "shabbat" && !shabbat) return false;
      if (s.screenKey === "omer" && !snapshot.omerText) return false;
      if (s.screenKey === "chanukah" && !snapshot.chanukahText) return false;
      if (s.screenKey === "fast" && !snapshot.fastName) return false;
      if (s.screenKey === "bulletin" && bulletinItems.length === 0) return false;
      if (s.screenKey === "netz" && !netzVisible) return false;
      if (s.screenKey === "lessons" && lessonsScreen.length === 0) return false;
      if (s.screenKey === "memorial" && memorialsToday.length === 0) return false;
      if (s.screenKey === "serviceDuties" && (!serviceDuties || serviceDuties.items.length === 0)) return false;
      if (s.screenKey === "allMinyanPrayers" && (!allMinyanPrayers || allMinyanPrayers.groups.length === 0))
        return false;
      return true;
    });
  }, [
    previewNetz,
    screens,
    snapshot.omerText,
    snapshot.chanukahText,
    snapshot.fastName,
    shabbat,
    bulletinItems.length,
    style,
    netzVisible,
    lessonsScreen.length,
    memorialsToday.length,
    serviceDuties,
    allMinyanPrayers
  ]);
  const [index, setIndex] = useState(0);
  const [halachaSeifIndex, setHalachaSeifIndex] = useState(0);
  const timesScrollRef = useRef<HTMLDivElement | null>(null);
  const [timesStartOffset, setTimesStartOffset] = useState<number | null>(null);
  const screenCount = enabledScreens.length;
  const halachaSegments = useMemo(() => {
    const fromSegments = halacha?.segments?.map((item) => item.trim()).filter(Boolean) ?? [];
    if (fromSegments.length) return fromSegments;
    const single = halacha?.text?.trim();
    return single ? [single] : [];
  }, [halacha]);

  const goNextScreen = () => {
    if (screenCount < 2) return;
    setIndex((prev) => (prev + 1) % screenCount);
  };
  const goPrevScreen = () => {
    if (screenCount < 2) return;
    setIndex((prev) => (prev - 1 + screenCount) % screenCount);
  };

  useEffect(() => {
    if (!enabledScreens.length) return;
    const current = enabledScreens[index % enabledScreens.length];
    const baseSeconds = Math.max(5, current.durationSeconds);
    const isBulletin = current.screenKey === "bulletin";
    const bulletinCount = bulletinItems.length;
    const isHalacha = current.screenKey === "halacha";
    const durationMs =
      isBulletin && bulletinCount > 0
        ? baseSeconds * 1000 * bulletinCount
        : isHalacha && halachaSegments.length > 1
          ? baseSeconds * 1000 * halachaSegments.length
          : baseSeconds * 1000;
    const timer = setTimeout(() => setIndex((prev) => (prev + 1) % enabledScreens.length), durationMs);
    return () => clearTimeout(timer);
  }, [enabledScreens, index, bulletinItems.length, halachaSegments.length]);

  useEffect(() => {
    setHalachaSeifIndex(0);
  }, [halachaSegments]);

  useEffect(() => {
    const current = enabledScreens[index % Math.max(enabledScreens.length, 1)];
    if (current?.screenKey !== "halacha" || halachaSegments.length < 2) return;
    const eachMs = Math.max(12, current.durationSeconds) * 1000;
    const id = window.setInterval(() => {
      setHalachaSeifIndex((prev) => (prev + 1) % halachaSegments.length);
    }, eachMs);
    return () => window.clearInterval(id);
  }, [enabledScreens, index, halachaSegments.length]);

  useEffect(() => {
    if (screenCount < 2) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "PageDown" || e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setIndex((prev) => (prev + 1) % screenCount);
      } else if (e.key === "ArrowRight" || e.key === "PageUp" || e.key === "Backspace") {
        e.preventDefault();
        setIndex((prev) => (prev - 1 + screenCount) % screenCount);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screenCount]);

  useEffect(() => {
    if (disableFullscreen) return;
    // כניסה אוטומטית למסך מלא. דפדפנים חוסמים מסך מלא ללא מחווה — מנסים בטעינה
    // (קיוסק/הרשאה), אחרי reload, ובכל לחיצה אם עדיין לא במסך מלא. לחיצה שנייה מוציאה.
    type FsElement = HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
      msRequestFullscreen?: () => Promise<void> | void;
    };
    type FsDocument = Document & {
      webkitFullscreenElement?: Element | null;
      msFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
      msExitFullscreen?: () => Promise<void> | void;
    };
    const DISPLAY_FS_KEY = "display-want-fullscreen";
    const settle = (result: Promise<void> | void) => {
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch(() => {});
      }
    };
    const isFullscreen = () => {
      if (typeof document === "undefined") return false;
      const doc = document as FsDocument;
      return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
    };
    let userExited = false;
    const requestFullscreen = () => {
      if (typeof document === "undefined" || userExited) return;
      if (isFullscreen()) return;
      const el = document.documentElement as FsElement;
      const fn = el.requestFullscreen ?? el.webkitRequestFullscreen ?? el.msRequestFullscreen;
      if (!fn) return;
      try {
        settle(fn.call(el));
      } catch {
        /* הדפדפן דחה — נחכה למחווה הבאה */
      }
    };
    const exitFullscreen = () => {
      if (typeof document === "undefined" || !isFullscreen()) return;
      const doc = document as FsDocument;
      const fn = doc.exitFullscreen ?? doc.webkitExitFullscreen ?? doc.msExitFullscreen;
      if (!fn) return;
      try {
        settle(fn.call(doc));
      } catch {
        /* ignore */
      }
    };
    const shouldIgnoreToggle = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest("a, button, input, textarea, select, [role='button']"));
    };

    try {
      sessionStorage.setItem(DISPLAY_FS_KEY, "1");
    } catch {
      /* ignore */
    }

    requestFullscreen();
    const retryIds = [400, 1200, 3000].map((ms) => window.setTimeout(requestFullscreen, ms));

    let wakeLock: { release: () => Promise<void>; addEventListener: (type: string, fn: () => void) => void } | null = null;
    const requestWakeLock = () => {
      const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<typeof wakeLock> } };
      if (!nav.wakeLock || document.visibilityState !== "visible") return;
      void nav.wakeLock
        .request("screen")
        .then((lock) => {
          wakeLock = lock;
          lock?.addEventListener("release", () => {
            wakeLock = null;
          });
        })
        .catch(() => {});
    };
    requestWakeLock();
    const onWakeVisible = () => {
      if (document.visibilityState === "visible") requestWakeLock();
    };
    document.addEventListener("visibilitychange", onWakeVisible);

    const onClick = (event: MouseEvent) => {
      if (shouldIgnoreToggle(event.target)) return;
      if (isFullscreen()) {
        userExited = true;
        exitFullscreen();
      } else {
        userExited = false;
        requestFullscreen();
      }
    };
    const onKeyDown = () => {
      if (!isFullscreen()) requestFullscreen();
    };
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      retryIds.forEach((id) => clearTimeout(id));
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onWakeVisible);
      void wakeLock?.release?.();
    };
  }, [disableFullscreen]);

  const currentScreen = enabledScreens.length ? enabledScreens[index % enabledScreens.length].screenKey : null;
  const isWoodSilverRevolution = style === "woodSilver" && ENABLE_WOOD_SILVER_REVOLUTION_LAYOUT;
  const isVeryBold = style === "veryBold";
  /** כמו woodSilver revolution: יום | שעון | תאריך עברי בכותרת — גם ב־Classic */
  const useCenterClockBand = !isVeryBold && (isWoodSilverRevolution || style === "classic" || style === "royalBlue");
  const nowJerusalem = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jerusalem" }));
  const nowMinutes = nowJerusalem.getHours() * 60 + nowJerusalem.getMinutes();
  /** הקיר תמיד חי: אם הוא כבר על היום הבא, זה הגלגול של צאת הכוכבים */
  const scheduleNow = (isIsoDate(viewDate) ? scheduleNowMinutes(viewDate, nowMinutes, true) : null) ?? nowMinutes;
  const [viewYear, viewMonth, viewDay] = (viewDate || "").split("-").map(Number);
  const viewJsDay =
    Number.isFinite(viewYear) && Number.isFinite(viewMonth) && Number.isFinite(viewDay)
      ? new Date(Date.UTC(viewYear, viewMonth - 1, viewDay, 12, 0, 0)).getUTCDay()
      : nowJerusalem.getDay();
  // לפי viewDate (זהה בשרת ובלקוח) — לא Date.now(), כדי למנוע hydration mismatch
  const jerusalemWeekdayLong = WEEKDAY_HE[viewJsDay] ?? "יום ראשון";
  /** לפי היום ההלכתי (viewDate), לא לפי שעון אזרחי — אחרי צאת שבת לא מציגים זמני השבוע הבא. */
  const headerCandleLighting = shabbat?.candleLighting ?? (viewJsDay === 5 || viewJsDay === 6 ? snapshot.candleLighting : null);
  const headerHavdalah = shabbat?.havdalah ?? (viewJsDay === 5 || viewJsDay === 6 ? snapshot.havdalah : null);
  const showHeaderShabbatZmanim =
    (viewJsDay === 5 || viewJsDay === 6) && Boolean(headerCandleLighting || headerHavdalah);
  /** בשבת, ובערב שבת מחצות (כשזמני התפילה מוסתרים). בכותרת עם שעון באמצע הזמנים כבר מוצגים. */
  const mainShabbatZmanim =
    (viewJsDay === 6 || (viewJsDay === 5 && hideMainTimes)) &&
    !useCenterClockBand &&
    (headerCandleLighting || headerHavdalah)
      ? {
          candle: headerCandleLighting,
          havdalah: headerHavdalah,
          candleLabel: shabbat?.candleLabel ?? "כניסת שבת",
          havdalahLabel: shabbat?.havdalahLabel ?? "צאת שבת"
        }
      : null;
  /** אחרי צאת הכוכבים: תפילות הערב של היום שנגמר נשארות עד רבע שעה אחרי זמנן */
  const tonightSlots = useMemo(
    () =>
      scheduleNow !== -1
        ? []
        : sortedSectionItemsWithMinutes(
            tonightPrayers.map((slot) => ({ ...slot, kind: "prayer" as const }))
          ).filter((row) => row.totalMinutes >= nowMinutes - TONIGHT_PRAYER_GRACE_MINUTES),
    [tonightPrayers, scheduleNow, nowMinutes]
  );
  const tonightNextIdx = tonightSlots.findIndex((row) => row.totalMinutes >= nowMinutes);
  const todaySectionItems = timeSections[0]?.items ?? [
    ...snapshot.zmanim.map((row) => ({ label: row.label, time: row.time, kind: "zman" as const })),
    ...prayerSchedule.map((row) => ({ label: row.label, time: row.time, details: row.details, kind: "prayer" as const }))
  ];
  const todayMergedTimes = sortedSectionItemsWithMinutes(todaySectionItems);
  const nextTodayIdx = todayMergedTimes.findIndex((item) => item.totalMinutes >= scheduleNow);
  const pastAllTodaySlots = nextTodayIdx === -1;

  let nextSectionIndex = 0;
  let nextSlotIndexInSection = nextTodayIdx === -1 ? 0 : nextTodayIdx;
  if (pastAllTodaySlots && timeSections[1]?.items?.length) {
    const tomorrowMerged = sortedSectionItemsWithMinutes(timeSections[1].items);
    const alotTomorrowIdx = tomorrowMerged.findIndex((item) => item.label.trim() === "עלות השחר");
    if (alotTomorrowIdx >= 0) {
      nextSectionIndex = 1;
      nextSlotIndexInSection = alotTomorrowIdx;
    }
  }
  if (tonightNextIdx >= 0) nextSectionIndex = -1;

  const todayPrayerTimes = todayMergedTimes.filter((item) => item.kind === "prayer");
  const tomorrowPrayerTimes = timeSections[1]?.items?.length
    ? sortedSectionItemsWithMinutes(timeSections[1].items).filter((item) => item.kind === "prayer")
    : [];
  const fullScheduleShown = fullScheduleSections ?? timeSections;
  const fullScheduleHasPrayers = fullScheduleShown.some((section) =>
    section.items.some((item) => item.kind === "prayer")
  );
  const nextPrayer = (() => {
    if (tonightNextIdx >= 0) return tonightSlots[tonightNextIdx];
    if (todayPrayerTimes.length) {
      const idx = todayPrayerTimes.findIndex((item) => item.totalMinutes >= scheduleNow);
      if (idx !== -1) return todayPrayerTimes[idx];
    }
    if (!tomorrowPrayerTimes.length) return null;
    return tomorrowPrayerTimes[0];
  })();
  /** להדגשה במסך «זמני תפילות» בלבד — רק תפילה עתידית באותו יום לפי שעון ירושלים */
  const nextTodayPrayerHighlight =
    tonightNextIdx >= 0
      ? { label: tonightSlots[tonightNextIdx].label, time: tonightSlots[tonightNextIdx].time, tonight: true }
      : todayPrayerTimes.length === 0
        ? null
        : (() => {
            const idx = todayPrayerTimes.findIndex((item) => item.totalMinutes >= scheduleNow);
            if (idx === -1) return null;
            const p = todayPrayerTimes[idx];
            return { label: p.label, time: p.time };
          })();
  const prayerTimesScreenGroups = useMemo(() => {
    const groups = groupPrayersForDisplay(prayerSchedule);
    if (!tonightSlots.length) return groups;
    const shown = tonightPrayers.filter((slot) =>
      tonightSlots.some((row) => row.label === slot.label && row.time === slot.time)
    );
    const tonightGroups = groupPrayersForDisplay(shown).map((group) => ({
      ...group,
      title: group.title ? `${group.title} הערב` : "הערב",
      rows: group.rows.map((row) => ({ ...row, tonight: true }))
    }));
    return [...tonightGroups, ...groups];
  }, [prayerSchedule, tonightPrayers, tonightSlots]);
  const prayerTimesNextBanner =
    nextTodayPrayerHighlight &&
    (() => {
      const h = nextTodayPrayerHighlight;
      return `התפילה הבאה: ${h.label} - ${h.time}`;
    })();
  const amidahAddition = snapshot.amidahAdditionText;
  const shouldAutoScroll =
    currentScreen === "main" &&
    timeSections.length > 0 &&
    !isWoodSilverRevolution &&
    !isVeryBold &&
    scheduleTimesListMode !== "prayers_only";
  const halachaClosingLinePattern = /["״']?\s*כל השונה הלכות בכל יום\s+מובטח לו שהוא בן העולם הבא["״']?\s*$/;
  const currentHalachaBody = halachaSegments[halachaSeifIndex] ?? halacha?.text ?? "";
  const halachaText = halacha
    ? (() => {
        const raw = currentHalachaBody.trim();
        const closingLineMatch = raw.match(halachaClosingLinePattern)?.[0]?.trim() ?? null;
        const withoutClosing = closingLineMatch ? raw.replace(halachaClosingLinePattern, "").trim() : raw;
        const withSentenceBreaks = withoutClosing.replace(/\.\s+/g, ".\n");
        const normalized = withSentenceBreaks.replace(/\n{3,}/g, "\n\n").trim();
        const idx = normalized.indexOf(":");
        if (idx === -1) return { intro: null, body: normalized, closingLine: closingLineMatch };
        const intro = normalized.slice(0, idx + 1).trim();
        const body = normalized.slice(idx + 1).trim();
        if (!intro || !body) return { intro: null, body: normalized, closingLine: closingLineMatch };
        return { intro, body, closingLine: closingLineMatch };
      })()
    : null;
  const chapterHebrew = halacha?.chapterNumber ? toHebrewNumber(halacha.chapterNumber) : "";
  const sectionHebrew = halacha?.sectionNumber ? toHebrewNumber(halacha.sectionNumber) : "";
  const halachaHeaderLabel =
    halacha &&
    (chapterHebrew && sectionHebrew
      ? `פרק ${chapterHebrew} הלכה ${sectionHebrew}`
      : halacha.title);
  const halachaSeifCounter =
    halachaSegments.length > 1
      ? `סעיף ${toHebrewNumber(halachaSeifIndex + 1)} מתוך ${toHebrewNumber(halachaSegments.length)}`
      : null;
  const adminHref = synagogueId ? `/admin/gabbai/${synagogueId}` : null;
  const isAutoScrollReady = shouldAutoScroll && timesStartOffset !== null;
  const timesTrackStyle = (() => {
    if (!shouldAutoScroll) return undefined;
    const offsetPx = `${timesStartOffset ?? 0}px`;
    const base = { "--times-start-offset": offsetPx } as CSSProperties;
    if (!isAutoScrollReady) return base;
    return {
      ...base,
      animation: `display-times-scroll ${TIMES_LIST_SCROLL_DURATION_SEC}s linear infinite`,
      willChange: "transform"
    } as CSSProperties;
  })();

  useLayoutEffect(() => {
    if (!shouldAutoScroll) {
      setTimesStartOffset(null);
      return;
    }
    const listEl = timesScrollRef.current;
    if (!listEl) {
      setTimesStartOffset(0);
      return;
    }

    const nextRow = listEl.querySelector('[data-next-anchor="true"]') as HTMLDivElement | null;
    if (!nextRow) {
      setTimesStartOffset(0);
      return;
    }

    const listRect = listEl.getBoundingClientRect();
    const rowRect = nextRow.getBoundingClientRect();
    const rowCenter = rowRect.top - listRect.top + rowRect.height / 2;
    const containerCenter = listEl.clientHeight / 2;
    setTimesStartOffset(Math.max(0, rowCenter - containerCenter));
  }, [shouldAutoScroll, nextSectionIndex, nextSlotIndexInSection, timeSections, index, tonightSlots, tonightNextIdx]);

  const renderTonightSection = (duplicate: boolean) =>
    tonightSlots.length ? (
      <div className="display-time-section">
        <div className="display-time-section-title">הערב</div>
        {tonightSlots.map((item, idx) => {
          const isNext = idx === tonightNextIdx;
          return (
            <div
              key={`${duplicate ? "dup-" : ""}tonight-${item.label}-${item.time}-${idx}`}
              data-next-anchor={isNext && !duplicate ? "true" : undefined}
              className={`display-time-row display-time-row--prayer ${isNext ? "display-time-row--next" : ""}`}
            >
              <div className="display-time-main">
                <span className="display-time-label display-time-label--prayer">{`תפילת ${item.label}`}</span>
                <span className="display-time-value-wrap">
                  <span className={isNext ? "display-time-value display-time-value--next" : "display-time-value"}>
                    {item.time}
                  </span>
                </span>
              </div>
              {item.details ? <div className="display-time-details">{item.details}</div> : null}
            </div>
          );
        })}
        <div className="display-times-section-gap" />
      </div>
    ) : null;

  return (
    <main
      className={`display display--${style}${isVeryBold ? ` display-palette--${palette}` : ""}`}
      data-display-palette={isVeryBold ? palette : undefined}
      data-display-font={font}
    >
      {!enabledScreens.length ? (
        <div className="display-empty">אין מסכים פעילים לתצוגה</div>
      ) : (
      <div className="display-frame">
        {screenCount > 1 ? (
          <>
            <button
              type="button"
              className="display-nav-edge display-nav-edge--prev"
              aria-label="מסך קודם"
              title="מסך קודם (חץ ימינה)"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                goPrevScreen();
              }}
            />
            <button
              type="button"
              className="display-nav-edge display-nav-edge--next"
              aria-label="מסך הבא"
              title="מסך הבא (חץ שמאלה / רווח)"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                goNextScreen();
              }}
            />
          </>
        ) : null}
        <header
          className={cn(
            "display-header",
            useCenterClockBand && "display-header--center-clock-band",
            isVeryBold && "display-header--very-bold"
          )}
        >
          {isVeryBold ? (
            <>
              <div
                className="display-vb-bar"
                role="status"
                aria-label={`מסך ${index + 1} מתוך ${enabledScreens.length}: ${jerusalemWeekdayLong}, ${snapshot.hebrewDate}`}
              >
                <div
                  className="display-vb-date"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    void refreshLive();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void refreshLive();
                    }
                  }}
                  aria-label="רענון נתוני התצוגה"
                  title="רענון"
                >
                  {snapshot.hebrewDate}
                </div>
                <h1 className="display-vb-name">
                  {minyanName ? `${synagogueName} · ${minyanName}` : synagogueName}
                </h1>
                <div className="display-vb-day">{jerusalemWeekdayLong}</div>
              </div>
              {adminHref ? (
                <Link
                  href={adminHref}
                  className="display-vb-clock display-clock-admin-hit"
                  aria-label="מעבר לממשק ניהול בית הכנסת"
                  prefetch={false}
                >
                  <LiveClock showSeconds={false} />
                </Link>
              ) : (
                <div className="display-vb-clock">
                  <LiveClock showSeconds={false} />
                </div>
              )}
            </>
          ) : useCenterClockBand ? (
            <div
              className={cn(
                "display-ws-header-band",
                showHeaderShabbatZmanim && "display-ws-header-band--shabbat"
              )}
              role="status"
              aria-label={
                showHeaderShabbatZmanim
                  ? `מסך ${index + 1} מתוך ${enabledScreens.length}: ${jerusalemWeekdayLong}, ${snapshot.hebrewDate}. ${shabbat?.candleLabel ?? "כניסת שבת"} ${headerCandleLighting ?? ""}, ${shabbat?.havdalahLabel ?? "צאת השבת"} ${headerHavdalah ?? ""}`
                  : `מסך ${index + 1} מתוך ${enabledScreens.length}: ${jerusalemWeekdayLong}, ${snapshot.hebrewDate}`
              }
            >
              <div className="display-ws-side display-ws-side--day">
                <div className="display-ws-lozenge display-ws-lozenge--day">{jerusalemWeekdayLong}</div>
                {showHeaderShabbatZmanim && headerCandleLighting ? (
                  <div className="display-ws-shabbat-zman display-ws-shabbat-zman--in">
                    <Flame className="display-ws-shabbat-zman-icon" aria-hidden strokeWidth={2.25} />
                    <span className="display-ws-shabbat-zman-label">
                      {shabbat?.candleLabel ?? "כניסת שבת"}
                    </span>
                    <span className="display-ws-shabbat-zman-time">{headerCandleLighting}</span>
                  </div>
                ) : null}
              </div>
              {adminHref ? (
                <Link
                  href={adminHref}
                  className="display-ws-clock-circle display-clock-admin-hit"
                  aria-label="מעבר לממשק ניהול בית הכנסת"
                  prefetch={false}
                >
                  <LiveClock showSeconds={style !== "classic"} />
                </Link>
              ) : (
                <div className="display-ws-clock-circle">
                  <LiveClock showSeconds={style !== "classic"} />
                </div>
              )}
              <div className="display-ws-side display-ws-side--date">
                <div
                  className="display-ws-lozenge display-ws-lozenge--hebrew-date display-ws-lozenge--refresh"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    void refreshLive();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void refreshLive();
                    }
                  }}
                  aria-label="רענון נתוני התצוגה"
                  title="רענון"
                >
                  {snapshot.hebrewDate}
                </div>
                {showHeaderShabbatZmanim && headerHavdalah ? (
                  <div className="display-ws-shabbat-zman display-ws-shabbat-zman--out">
                    <MoonStar className="display-ws-shabbat-zman-icon" aria-hidden strokeWidth={2.25} />
                    <span className="display-ws-shabbat-zman-label">
                      {shabbat?.havdalahLabel ?? "צאת השבת"}
                    </span>
                    <span className="display-ws-shabbat-zman-time">{headerHavdalah}</span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div
                className="display-screen-dots"
                role="status"
                aria-label={`מסך ${index + 1} מתוך ${enabledScreens.length}`}
              >
                {enabledScreens.map((_, i) => (
                  <span
                    key={i}
                    className={i === index ? "display-screen-dot display-screen-dot--active" : "display-screen-dot"}
                    aria-hidden
                  />
                ))}
              </div>
              <h1 className="display-title">
                {minyanName ? `${synagogueName} - ${minyanName}` : synagogueName}
              </h1>
              {adminHref ? (
                <Link
                  href={adminHref}
                  className="display-header-clock display-clock-admin-hit"
                  aria-label="מעבר לממשק ניהול בית הכנסת"
                  prefetch={false}
                >
                  <LiveClock showSeconds />
                </Link>
              ) : (
                <div className="display-header-clock">
                  <LiveClock showSeconds />
                </div>
              )}
            </>
          )}
        </header>

        <div
          key={`${index}-${currentScreen}`}
          className="display-screen-stage"
        >
        {currentScreen === "clock" ? (
          <section className="display-datetime-screen">
            <div className="display-datetime-pair">
              <AnalogClock />
              <div className="display-datetime-digital-col">
                <div dir="ltr">
                  <LiveClock className="display-datetime-digital" splitSeconds />
                </div>
                {nextPrayer ? (
                  <p className="display-datetime-next-prayer">
                    <span className="display-datetime-next-prayer-label">התפילה הבאה:</span>
                    <span className="display-datetime-next-prayer-detail">
                      {nextPrayer.label}{" "}
                      <span className="display-datetime-next-prayer-at">
                        ב־<span dir="ltr">{nextPrayer.time}</span>
                      </span>
                    </span>
                  </p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {currentScreen === "omer" ? (
          <section
            className={cn(
              "display-clock-screen display-card",
              isWoodSilverRevolution && "display-clock-screen--ws-revolution",
              style === "classic" && useCenterClockBand && "display-clock-screen--classic-band"
            )}
          >
            <p className="display-omer-line">{snapshot.omerText}</p>
          </section>
        ) : null}

        {currentScreen === "memorial" ? (
          <section
            className={cn(
              "display-clock-screen display-card display-memorial-screen",
              isWoodSilverRevolution && "display-clock-screen--ws-revolution"
            )}
          >
            <MemorialBoard items={memorialsToday} />
          </section>
        ) : null}

        {currentScreen === "serviceDuties" && serviceDuties ? (
          <section
            className={cn(
              "display-clock-screen display-card display-service-duties-screen",
              isWoodSilverRevolution && "display-clock-screen--ws-revolution"
            )}
          >
            <ServiceDutiesBoard title={serviceDuties.title} items={serviceDuties.items} />
          </section>
        ) : null}

        {currentScreen === "allMinyanPrayers" && allMinyanPrayers ? (
          <section
            className={cn(
              "display-clock-screen display-card display-all-minyan-prayers-screen",
              isWoodSilverRevolution && "display-clock-screen--ws-revolution"
            )}
          >
            <AllMinyanPrayersBoard data={allMinyanPrayers} />
          </section>
        ) : null}

        {currentScreen === "chanukah" ? (
          <section
            className={cn(
              "display-clock-screen display-card display-chanukah-screen",
              isWoodSilverRevolution && "display-clock-screen--ws-revolution",
              style === "classic" && useCenterClockBand && "display-clock-screen--classic-band"
            )}
          >
            <ChanukahScreenBoard
              title={snapshot.chanukahScreenTitle ?? snapshot.chanukahText}
              litCandles={snapshot.chanukahLitCandles}
            />
          </section>
        ) : null}

        {currentScreen === "fast" ? (
          <FastDayScreen
            name={snapshot.fastName}
            fastStart={snapshot.fastStart}
            fastEnd={snapshot.fastEnd}
            minchaTimes={weekdayMinchaClockTimes(prayerSchedule)}
          />
        ) : null}

        {currentScreen === "netz" ? (
          <NetzBoard
            previewPhase={previewNetz}
            sourceTimes={snapshot.zmanimSourceTimes}
            variant="wall"
            className={cn(
              isWoodSilverRevolution && "display-clock-screen--ws-revolution",
              style === "classic" && useCenterClockBand && "display-clock-screen--classic-band"
            )}
          />
        ) : null}

        {currentScreen === "halacha" ? (
          <Card className="display-card">
            {halacha && halachaText ? (
              <>
                <CardHeader>
                  <CardTitle className="display-halacha-title display-halacha-title-row">
                    <span>{halachaHeaderLabel}</span>
                    {halachaSeifCounter ? (
                      <span className="display-halacha-source">{halachaSeifCounter}</span>
                    ) : null}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="display-halacha-text">
                    {halachaText.intro ? <span className="display-halacha-intro">{halachaText.intro}</span> : null}
                    {halachaText.intro ? <br /> : null}
                    {halachaText.body}
                    {halachaText.closingLine ? (
                      <span className="display-halacha-signature">{halachaText.closingLine}</span>
                    ) : null}
                  </p>
                </CardContent>
              </>
            ) : (
              <CardContent className="display-daily-learning-body">
                <p className="display-daily-learning-empty">אין הלכה יומית להצגה.</p>
              </CardContent>
            )}
          </Card>
        ) : null}

        {currentScreen === "dailyLearning" ? (
          <Card className="display-card display-daily-learning-card">
            <CardHeader className="display-daily-learning-header">
              <CardTitle className="display-daily-learning-title">לימוד יומי</CardTitle>
            </CardHeader>
            <CardContent className="display-daily-learning-body">
              {dailyLearning.length ? (
                <AutoFit
                  className="display-daily-learning-fit"
                  contentClassName="display-daily-learning-fit-inner"
                  deps={[currentScreen, dailyLearning]}
                  grow
                  maxScale={1.28}
                  fillWidth
                >
                  {dailyLearning.length > DAILY_LEARNING_SPLIT_AFTER ? (
                    <div className="display-daily-learning-columns">
                      <DailyLearningRowList
                        rows={dailyLearning.slice(0, Math.ceil(dailyLearning.length / 2))}
                      />
                      <DailyLearningRowList
                        rows={dailyLearning.slice(Math.ceil(dailyLearning.length / 2))}
                      />
                    </div>
                  ) : (
                    <DailyLearningRowList rows={dailyLearning} />
                  )}
                </AutoFit>
              ) : (
                <p className="display-daily-learning-empty">לא ניתן לטעון את נתוני הלימוד כרגע.</p>
              )}
            </CardContent>
          </Card>
        ) : null}

        {currentScreen === "lessons" ? (
          <Card className="display-card display-lessons-card">
            <CardHeader className="display-lessons-header">
              <CardTitle className="display-lessons-title">שיעורים</CardTitle>
            </CardHeader>
            <CardContent className="display-lessons-body">
              <AutoFit
                className="display-lessons-fit"
                contentClassName="display-lessons-fit-inner"
                deps={[currentScreen, lessonsScreen]}
                grow
                maxScale={2.35}
                fillWidth
              >
                <LessonsScreenBoard days={lessonsScreen} variant="wall" />
              </AutoFit>
            </CardContent>
          </Card>
        ) : null}

        {currentScreen === "prayerTimes" ? (
          <Card className="display-card display-prayer-times-card">
            <CardHeader className="display-prayer-times-header">
              <CardTitle className="display-times-title">זמני תפילות</CardTitle>
              {prayerTimesNextBanner ? (
                <p className="display-next-prayer">{prayerTimesNextBanner}</p>
              ) : null}
            </CardHeader>
            <CardContent className="display-prayer-times-body">
              {prayerTimesScreenGroups.length === 0 ? (
                <p className="display-daily-learning-empty">אין תפילות להיום.</p>
              ) : (
                <AutoFit
                  className="display-prayer-times-fit"
                  contentClassName="display-prayer-times-fit-inner"
                  deps={[currentScreen, prayerTimesScreenGroups, prayerTimesNextBanner]}
                >
                  <PrayerTimesGroupedRows
                    groups={prayerTimesScreenGroups}
                    nextHighlight={nextTodayPrayerHighlight}
                  />
                </AutoFit>
              )}
            </CardContent>
          </Card>
        ) : null}

        {currentScreen === "fullSchedule" ? (
          <Card className="display-card display-full-schedule-card">
            <CardHeader className="display-full-schedule-header">
              <CardTitle className="display-times-title">לוח זמנים</CardTitle>
              {nextPrayer && fullScheduleHasPrayers ? (
                <p className="display-next-prayer">
                  התפילה הבאה: {nextPrayer.label} - {nextPrayer.time}
                </p>
              ) : null}
            </CardHeader>
            <CardContent className="display-full-schedule-body">
              {(() => {
                const sections = fullScheduleShown;
                const timeline = [
                  ...sortedSectionItemsWithMinutes(sections[0]?.items ?? []).map((row) => ({
                    ...row,
                    dayOffset: 0 as const,
                    dayTag: null as string | null
                  })),
                  ...sortedSectionItemsWithMinutes(sections[1]?.items ?? []).map((row) => ({
                    ...row,
                    dayOffset: 1 as const,
                    dayTag: "מחר" as string | null
                  }))
                ];
                if (!timeline.length) {
                  return <p className="display-daily-learning-empty">אין זמנים להצגה.</p>;
                }
                const tonightTiles = fullScheduleHasPrayers
                  ? tonightSlots.map((row) => ({ ...row, dayOffset: 0 as const, dayTag: "הערב" as string | null }))
                  : [];
                const dayWindow = fullScheduleWindow(
                  timeline,
                  scheduleNow,
                  jerusalemMinutesOfIso(snapshot.zmanimSourceTimes?.sunset ?? null),
                  10 - tonightTiles.length
                );
                const visible = [...tonightTiles, ...dayWindow.visible];
                const nextLocalIdx =
                  tonightTiles.length && tonightNextIdx >= 0
                    ? tonightNextIdx
                    : dayWindow.nextLocalIdx >= 0
                      ? tonightTiles.length + dayWindow.nextLocalIdx
                      : -1;
                return (
                  <AutoFit
                    className="display-full-schedule-fit"
                    contentClassName="display-full-schedule-fit-inner"
                    grow
                    maxScale={2.4}
                    deps={[currentScreen, visible, nextLocalIdx]}
                  >
                    <div className="display-full-schedule-flow" dir="rtl">
                      {visible.map((item, idx) => {
                        const isNext = idx === nextLocalIdx;
                        const isPast = nextLocalIdx === -1 ? true : idx < nextLocalIdx;
                        const isPrayer = item.kind === "prayer";
                        const isLesson = item.kind === "lesson";
                        const label = isPrayer ? `תפילת ${item.label}` : item.label;
                        return (
                          <article
                            key={`${item.dayOffset}-${item.kind}-${item.label}-${item.time}-${idx}`}
                            className={cn(
                              "display-full-schedule-tile",
                              isPrayer && "display-full-schedule-tile--prayer",
                              isLesson && "display-full-schedule-tile--lesson",
                              isNext && "display-full-schedule-tile--next",
                              isPast && !isNext && "display-full-schedule-tile--past"
                            )}
                          >
                            {idx > 0 ? (
                              <span
                                className={cn(
                                  "display-full-schedule-arrow",
                                  idx === nextLocalIdx && "display-full-schedule-arrow--to-next"
                                )}
                                aria-hidden
                              >
                                <ChevronLeft strokeWidth={2.75} />
                              </span>
                            ) : null}
                            {isNext ? (
                              <span className="display-full-schedule-next-badge">הבא</span>
                            ) : null}
                            {item.dayTag ? (
                              <span className="display-full-schedule-day-tag">{item.dayTag}</span>
                            ) : null}
                            <p className="display-full-schedule-tile-label">{label}</p>
                            <p className="display-full-schedule-tile-time">{item.time}</p>
                            {"details" in item && item.details ? (
                              <p className="display-full-schedule-tile-details">{item.details}</p>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </AutoFit>
                );
              })()}
            </CardContent>
          </Card>
        ) : null}

        {currentScreen === "main" ? (
          <section className={cn("display-main-grid", isWoodSilverRevolution && "display-main-grid--ws-revolution", hideMainTimes && "display-main-grid--info-only")}>
            <div className="display-main-primary">
              <div className="display-main-primary-stack">
                <PrimaryInfoStack
                  snapshot={snapshot}
                  isWoodSilverRevolution={isWoodSilverRevolution}
                  hideChromeDates={isWoodSilverRevolution || isVeryBold}
                  amidahAddition={amidahAddition}
                  mevarchimText={shabbatMevarchimText}
                  omitWeekdayAdditions={hideMainTimes}
                  shabbatZmanim={mainShabbatZmanim}
                />
              </div>
            </div>

            {!isWoodSilverRevolution && !hideMainTimes ? (
            <Card
              className={cn(
                "display-card display-main-times-card",
                isVeryBold && scheduleTimesListMode === "prayers_only" && "display-main-times-card--prayers"
              )}
            >
              {!(isVeryBold && scheduleTimesListMode === "prayers_only") ? (
                <CardHeader>
                  <CardTitle className="display-times-title">
                    {scheduleTimesListMode === "prayers_only" ? "זמני תפילות" : "זמני היום ותפילות"}
                  </CardTitle>
                  {nextPrayer ? (
                    <p className="display-next-prayer">
                      התפילה הבאה: {nextPrayer.label} - {nextPrayer.time}
                    </p>
                  ) : null}
                </CardHeader>
              ) : null}
              {isVeryBold && scheduleTimesListMode === "prayers_only" ? (
                <CardContent className="display-prayer-times-body">
                  {prayerTimesScreenGroups.length === 0 ? (
                    <p className="display-daily-learning-empty">אין תפילות להיום.</p>
                  ) : (
                    <AutoFit
                      className="display-prayer-times-fit"
                      contentClassName="display-prayer-times-fit-inner"
                      deps={[currentScreen, prayerTimesScreenGroups, nextTodayPrayerHighlight]}
                    >
                      <PrayerTimesGroupedRows
                        groups={prayerTimesScreenGroups}
                        nextHighlight={nextTodayPrayerHighlight}
                      />
                    </AutoFit>
                  )}
                </CardContent>
              ) : (
              <CardContent className="display-times-content">
                <div
                  ref={timesScrollRef}
                  className={cn("display-times-list", !shouldAutoScroll && "display-times-list--static")}
                >
                  <div
                    className={isAutoScrollReady ? "display-times-track display-times-track--auto" : "display-times-track"}
                    style={timesTrackStyle}
                  >
                  {renderTonightSection(false)}
                  {timeSections.map((section, sectionIndex) => (
                    <div key={`section-${sectionIndex}`} className="display-time-section">
                      <div className="display-time-section-title">{section.title}</div>
                      {section.items
                        .map((row) => {
                          const [h, m] = row.time.split(":").map(Number);
                          return { ...row, totalMinutes: h * 60 + m };
                        })
                        .sort((a, b) => a.totalMinutes - b.totalMinutes)
                        .map((item, idx) => {
                          const isNext = sectionIndex === nextSectionIndex && idx === nextSlotIndexInSection;
                          const isPrayer = item.kind === "prayer";
                          const isLesson = item.kind === "lesson";
                          return (
                            <div
                              key={`${sectionIndex}-${item.kind}-${item.label}-${item.time}-${idx}`}
                              data-next-anchor={isNext ? "true" : undefined}
                              className={`display-time-row ${isPrayer ? "display-time-row--prayer" : ""} ${isLesson ? "display-time-row--lesson" : ""} ${isNext ? "display-time-row--next" : ""}`}
                            >
                              <div className="display-time-main">
                                <span className={isPrayer ? "display-time-label display-time-label--prayer" : isLesson ? "display-time-label display-time-label--lesson" : "display-time-label"}>
                                  {isPrayer ? `תפילת ${item.label}` : item.label}
                                </span>
                                <span className="display-time-value-wrap">
                                  <span className={isNext ? "display-time-value display-time-value--next" : "display-time-value"}>{item.time}</span>
                                  {sectionIndex === 1 ? <span className="display-time-tomorrow-note">מחר</span> : null}
                                </span>
                              </div>
                              {"details" in item && item.details ? <div className="display-time-details">{item.details}</div> : null}
                            </div>
                          );
                        })}
                      {sectionIndex === 0 ? <div className="display-times-section-gap" /> : null}
                    </div>
                  ))}
                  {shouldAutoScroll ? <div className="display-times-loop-gap" /> : null}
                  {shouldAutoScroll ? renderTonightSection(true) : null}
                  {shouldAutoScroll ? timeSections.map((section, sectionIndex) => (
                    <div key={`dup-section-${sectionIndex}`} className="display-time-section">
                      <div className="display-time-section-title">{section.title}</div>
                      {section.items
                        .map((row) => {
                          const [h, m] = row.time.split(":").map(Number);
                          return { ...row, totalMinutes: h * 60 + m };
                        })
                        .sort((a, b) => a.totalMinutes - b.totalMinutes)
                        .map((item, idx) => {
                          const isNext = sectionIndex === nextSectionIndex && idx === nextSlotIndexInSection;
                          const isPrayer = item.kind === "prayer";
                          const isLesson = item.kind === "lesson";
                          return (
                            <div
                              key={`dup-${sectionIndex}-${item.kind}-${item.label}-${item.time}-${idx}`}
                              className={`display-time-row ${isPrayer ? "display-time-row--prayer" : ""} ${isLesson ? "display-time-row--lesson" : ""} ${isNext ? "display-time-row--next" : ""}`}
                            >
                              <div className="display-time-main">
                                <span className={isPrayer ? "display-time-label display-time-label--prayer" : isLesson ? "display-time-label display-time-label--lesson" : "display-time-label"}>
                                  {isPrayer ? `תפילת ${item.label}` : item.label}
                                </span>
                                <span className="display-time-value-wrap">
                                  <span className={isNext ? "display-time-value display-time-value--next" : "display-time-value"}>{item.time}</span>
                                  {sectionIndex === 1 ? <span className="display-time-tomorrow-note">מחר</span> : null}
                                </span>
                              </div>
                              {"details" in item && item.details ? <div className="display-time-details">{item.details}</div> : null}
                            </div>
                          );
                        })}
                      {sectionIndex === 0 ? <div className="display-times-section-gap" /> : null}
                    </div>
                  )) : null}
                  </div>
                </div>
              </CardContent>
              )}
            </Card>
            ) : null}
          </section>
        ) : null}

        {currentScreen === "mainInfo" ? (
          <Card className="display-card display-info-card">
            <div className="display-info-stack">
              {nextPrayer ? (
                <p className="display-info-next-prayer">
                  התפילה הבאה: {nextPrayer.label} - {nextPrayer.time}
                </p>
              ) : null}
              <PrimaryInfoStack
                snapshot={snapshot}
                isWoodSilverRevolution={isWoodSilverRevolution}
                hideChromeDates={isWoodSilverRevolution || isVeryBold}
                amidahAddition={amidahAddition}
                mevarchimText={shabbatMevarchimText}
              />
            </div>
          </Card>
        ) : null}

        {currentScreen === "bulletin" ? (
          <DisplayBulletinScreen
            items={bulletinItems}
            secondsPerItem={enabledScreens[index % enabledScreens.length]?.durationSeconds ?? 20}
          />
        ) : null}

        {currentScreen === "shabbat" ? (
          <section className="display-shabbat-screen">
            {(() => {
              const shabbatInner = (
                <div className="display-shabbat-inner">
                  <div className="display-shabbat-hero">
                    <div className="display-shabbat-heading">
                      {(() => {
                        const occasion = shabbat?.parasha || snapshot.parasha;
                        const isChag = Boolean(shabbat?.isChag);
                        const weekdayChag = isChag && !shabbat?.isShabbatWeekend;
                        const chanukah = shabbat?.chanukahText?.trim() || "";
                        const withChanukah = (base: string) =>
                          chanukah ? (base ? `${base} · ${chanukah}` : chanukah) : base;
                        const titleBase = isVeryBold
                          ? weekdayChag
                            ? occasion || "יום טוב"
                            : "שבת"
                          : isChag
                            ? occasion || "יום טוב"
                            : "שבת קודש";
                        // ב־veryBold הכותרת מוסתרת — שם החג/הפרשה חייב להיות בשורה הנראית.
                        const subtitleBase = isVeryBold
                          ? occasion || (isChag ? "חג" : "")
                          : isChag
                            ? shabbat?.isShabbatWeekend
                              ? "שבת"
                              : ""
                            : occasion;
                        // חנוכה על השורה הראשונה הנראית: ב־veryBold זו שורת הפרשה, אחרת הכותרת.
                        const title = isVeryBold ? titleBase : withChanukah(titleBase);
                        const subtitle = isVeryBold ? withChanukah(subtitleBase) : subtitleBase;
                        return (
                          <>
                            <p className="display-shabbat-title">{title}</p>
                            {subtitle && (isVeryBold || subtitle !== title) ? (
                              <p className="display-shabbat-parasha">{subtitle}</p>
                            ) : null}
                          </>
                        );
                      })()}
                      {(() => {
                        const haftarah = shabbat?.haftarah ?? snapshot.haftarah;
                        if (!haftarah?.name && !haftarah?.source) return null;
                        return (
                          <p
                            className="display-shabbat-haftarah"
                            data-has-mincha={haftarah.mincha ? "" : undefined}
                          >
                            <span className="display-shabbat-haftarah-name">
                              {haftarah.name ? `הפטרת ${haftarah.name}` : "הפטרה"}
                            </span>
                            {haftarah.source ? (
                              <strong className="display-shabbat-haftarah-source">– {haftarah.source}</strong>
                            ) : null}
                            {haftarah.mincha ? (
                              <span className="display-shabbat-haftarah-name">+ {haftarah.mincha}</span>
                            ) : null}
                          </p>
                        );
                      })()}
                      {shabbat?.mevarchimText ? (
                        <p className="display-shabbat-mevarchim">{shabbat.mevarchimText}</p>
                      ) : null}
                    </div>

                    {(() => {
                      const candle = shabbat ? shabbat.candleLighting : snapshot.candleLighting;
                      const havdalah = shabbat ? shabbat.havdalah : snapshot.havdalah;
                      if (!candle && !havdalah) return null;
                      return (
                    <div className="display-shabbat-zmanim">
                      <Card className="display-card display-shabbat-zman-card">
                        <CardContent className="display-shabbat-zman-content">
                          <span className="display-shabbat-zman-heading">
                            <Flame className="display-shabbat-zman-icon" aria-hidden strokeWidth={2.25} />
                            <span className="display-shabbat-zman-label">{shabbat?.candleLabel ?? "כניסת שבת"}</span>
                          </span>
                          <span className="display-shabbat-zman-time display-accent">
                            {candle ?? "—"}
                          </span>
                        </CardContent>
                      </Card>
                      <Card className="display-card display-shabbat-zman-card">
                        <CardContent className="display-shabbat-zman-content">
                          <span className="display-shabbat-zman-heading">
                            <MoonStar className="display-shabbat-zman-icon" aria-hidden strokeWidth={2.25} />
                            <span className="display-shabbat-zman-label">{shabbat?.havdalahLabel ?? "צאת שבת"}</span>
                          </span>
                          <span className="display-shabbat-zman-time display-accent">
                            {havdalah ?? "—"}
                          </span>
                        </CardContent>
                      </Card>
                    </div>
                      );
                    })()}
                  </div>

                  {shabbat &&
                  (shabbat.agendaDays?.some((day) => day.items.length) ||
                    shabbat.agenda?.length ||
                    shabbat.prayers?.length) ? (
                    <ShabbatAgendaBoards
                      scaleFont={isVeryBold}
                      preferredDay={
                        viewDate && shabbat.erevIso && viewDate === shabbat.erevIso
                          ? 1
                          : shabbat.agendaDays?.find((day) => day.iso === viewDate)?.day ??
                            shabbat.preferredDay ??
                            1
                      }
                      days={shabbat.agendaDays ?? []}
                      fallbackWeekdayChag={Boolean(shabbat.isChag && !shabbat.isShabbatWeekend)}
                      fallbackIsChag={Boolean(shabbat.isChag)}
                      fallbackRows={
                        shabbat.agenda?.length
                          ? shabbat.agenda.map((row) => ({
                              label: row.content,
                              time: row.itemTime ?? ""
                            }))
                          : (shabbat.prayers ?? []).map((prayer) => ({
                              label: prayer.label,
                              time: prayer.time
                            }))
                      }
                    />
                  ) : null}
                </div>
              );

              if (isVeryBold) {
                return <div className="display-shabbat-fit display-shabbat-fit--fill">{shabbatInner}</div>;
              }

              return (
                <AutoFit className="display-shabbat-fit" deps={[currentScreen, shabbat, snapshot]}>
                  {shabbatInner}
                </AutoFit>
              );
            })()}
          </section>
        ) : null}
        </div>

        {footerText ? (
          <footer className="display-footer">
            <span className="display-footer-text">{footerText}</span>
          </footer>
        ) : null}
      </div>
      )}
    </main>
  );
}

/** תוספת ארוכה מוקטנת יחסית לגופן של העיצוב, כדי שלא תצא מהתא. */
function AdditionTileText({ text }: { text: string }) {
  const length = text.replace(/\s+/g, "").length;
  if (length < 12) return <>{text}</>;
  return (
    <span className={`display-addition-fit ${length >= 16 ? "display-addition-fit--xl" : "display-addition-fit--l"}`}>
      {text}
    </span>
  );
}

function PrimaryInfoStack({
  snapshot,
  isWoodSilverRevolution,
  hideChromeDates = false,
  amidahAddition,
  mevarchimText,
  omitWeekdayAdditions = false,
  shabbatZmanim = null
}: {
  snapshot: Snapshot;
  isWoodSilverRevolution: boolean;
  hideChromeDates?: boolean;
  amidahAddition: string | null;
  mevarchimText?: string | null;
  /** אחרי חצות בערב שבת/חג — בלי תוספות של תפילת חול */
  omitWeekdayAdditions?: boolean;
  /** בשבת עם תוספת אחת בלבד — כניסה ויציאה מתחת לתוספת, כדי שהאזור לא יישאר ריק */
  shabbatZmanim?: { candle: string | null; havdalah: string | null; candleLabel: string; havdalahLabel: string } | null;
}) {
  const omerTileText = snapshot.omerShortText ?? snapshot.omerText;
  const extraTiles = [omerTileText, amidahAddition, ...(snapshot.liturgicalTiles ?? [])]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => value.split("\n").map((line) => line.trim()).filter(Boolean))
    .filter((value) => !omitWeekdayAdditions || !WEEKDAY_ONLY_COMPACT_TILES.has(value));
  const additionTiles = [snapshot.rainText, omitWeekdayAdditions ? "" : snapshot.blessingText, ...extraTiles]
    .map((value) => value?.trim() ?? "")
    .filter(Boolean);
  const lastExtraSpans = additionTiles.length % 2 === 1;
  const additionTileCount = additionTiles.length;
  const shabbatZmanimTiles =
    !isWoodSilverRevolution && additionTileCount === 1 && shabbatZmanim
      ? [
          { key: "in", Icon: Flame, label: shabbatZmanim.candleLabel, time: shabbatZmanim.candle },
          { key: "out", Icon: MoonStar, label: shabbatZmanim.havdalahLabel, time: shabbatZmanim.havdalah }
        ]
      : null;
  const additionsClass =
    additionTileCount >= 5
      ? "display-main-additions display-main-additions--many"
      : additionTileCount === 3
        ? "display-main-additions display-main-additions--three"
        : additionTileCount >= 4
          ? "display-main-additions display-main-additions--four"
          : "display-main-additions";

  const parashaLine = [snapshot.parasha, snapshot.chanukahText?.trim()].filter(Boolean).join(" · ");

  return (
    <>
      <Card className="display-card display-main-date-card">
        <CardContent className="display-main-date-content !p-0">
          <p className="display-parasha">{parashaLine}</p>
          {snapshot.occasionGreeting ? (
            <p className="display-occasion-greeting">{snapshot.occasionGreeting}</p>
          ) : null}
          {mevarchimText ? <p className="display-mevarchim">{mevarchimText}</p> : null}
          {hideChromeDates ? (
            <p className="display-gregorian-date">{snapshot.gregorianDate}</p>
          ) : (
            <>
              <p className="display-hebrew-date">{snapshot.hebrewDate}</p>
              <p className="display-gregorian-date">{snapshot.gregorianDate}</p>
            </>
          )}
        </CardContent>
      </Card>

      {isWoodSilverRevolution ? (
        <div className="display-ws-additions-shell">
          <div className="display-ws-additions-inner">
            {additionTiles.map((text) => (
              <p key={text} className="display-addition-text">
                <AdditionTileText text={text} />
              </p>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={cn(additionsClass, shabbatZmanimTiles && "display-main-additions--shabbat-zmanim")}
          data-addition-count={additionTileCount}
        >
          {additionTiles.map((text, index) => (
            <Card
              key={text}
              className={`display-card${lastExtraSpans && index === additionTiles.length - 1 ? " display-addition-single" : ""}`}
            >
              <CardContent className="display-addition-content !p-0">
                <p className="display-addition-text">
                  <AdditionTileText text={text} />
                </p>
              </CardContent>
            </Card>
          ))}
          {shabbatZmanimTiles?.map(({ key, Icon, label, time }) => (
            <Card key={key} className="display-card display-main-shabbat-zman">
              <CardContent className="display-addition-content display-main-shabbat-zman-content !p-0">
                <span className="display-main-shabbat-zman-heading">
                  <Icon className="display-main-shabbat-zman-icon" aria-hidden strokeWidth={2.25} />
                  <span>{label}</span>
                </span>
                <span className="display-main-shabbat-zman-time display-accent">{time ?? "—"}</span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {isWoodSilverRevolution ? (
        <div className="display-ws-daf-shell">
          <Card className="display-card display-daf-card display-ws-daf-card-inner">
            <CardContent className="display-daf-content !p-0">
              <div className="display-daf-yomi">
                דף יומי: <span className="display-accent">{snapshot.dafYomi}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="display-card display-daf-card">
          <CardContent className="display-daf-content !p-0">
            <div className="display-daf-yomi">
              דף יומי: <span className="display-accent">{snapshot.dafYomi}</span>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function FastBoundsCards({
  fastStart,
  fastEnd
}: {
  fastStart?: string | null;
  fastEnd?: string | null;
}) {
  if (!fastStart && !fastEnd) return null;
  const single = Boolean(fastStart) !== Boolean(fastEnd);
  return (
    <div className="display-fast-bounds">
      {fastStart ? (
        <Card className={cn("display-card display-fast-bound-card", single && "display-fast-bound-card--single")}>
          <CardContent className="display-fast-bound-content !p-0">
            <p className="display-fast-bound-label">{FAST_START_LABEL}</p>
            <p className="display-fast-bound-time">{fastStart}</p>
          </CardContent>
        </Card>
      ) : null}
      {fastEnd ? (
        <Card className={cn("display-card display-fast-bound-card", single && "display-fast-bound-card--single")}>
          <CardContent className="display-fast-bound-content !p-0">
            <p className="display-fast-bound-label">{FAST_END_LABEL}</p>
            <p className="display-fast-bound-time">{fastEnd}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function FastDayScreen({
  name,
  fastStart,
  fastEnd,
  minchaTimes
}: {
  name?: string | null;
  fastStart?: string | null;
  fastEnd?: string | null;
  minchaTimes: string[];
}) {
  const times = [...new Set(minchaTimes.filter(Boolean))];
  return (
    <section className="display-card display-fast-screen">
      <p className="display-fast-screen-title">{name || "צום"}</p>
      <FastBoundsCards fastStart={fastStart} fastEnd={fastEnd} />
      <Card className="display-card display-fast-screen-mincha">
        <CardContent className="display-fast-screen-mincha-content !p-0">
          <p className="display-fast-screen-mincha-label">תפילת מנחה</p>
          {times.length ? (
            <div className="display-fast-screen-mincha-times">
              {times.map((time) => (
                <p key={time} className="display-fast-screen-mincha-time">
                  {time}
                </p>
              ))}
            </div>
          ) : (
            <p className="display-fast-screen-mincha-empty">אין שעה בלוח</p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

