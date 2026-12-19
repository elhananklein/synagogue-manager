import { cookies } from "next/headers";
import { getPublishedBulletinItems, type BulletinItem } from "@/lib/bulletin-board";
import { addDaysIsoDate, buildZmanimRows, FAST_END_LABEL, FAST_START_LABEL, fetchHebcalLeyningForDate, formatOmerShortLabel, getDisplaySnapshot, getTomorrowIsoDateFrom, resolveShabbatMevarchimText, toIsoDateJerusalem, type DailyLearningLine, type DisplaySnapshot } from "@/lib/hebcal";
import { resolveHaftarahDisplay, type HaftarahDisplay } from "@/lib/haftarah";
import { PREVIEW_LITURGICAL_TILES, previewTilesFromKeys } from "@/lib/liturgical-additions";
import { DISPLAY_STYLES, isDisplayPalette, resolveDisplayPalette } from "@/lib/display-theme";
import { isDisplayFont, resolveDisplayFont, type DisplayFont } from "@/lib/display-font";
import { getDisplayConfig, type DisplayPalette, type DisplayStyle, type ScheduleTimesListMode, type ScreenSetting } from "@/lib/display-config";
import { getPublicHomeData } from "@/lib/data/public-content";
import {
  applyFridayAgendaMinchaTime,
  buildPrayerScheduleForDay,
  buildShabbatPrayerSchedule,
  settingsNeedSundayZmanim
} from "@/lib/build-prayer-schedule";
import { getPublishedShabbatAgendaItems } from "@/lib/shabbat-agenda";
import { agendaTimedRowsForIso, erevMinchaTimeFromShabbatAgenda } from "@/lib/shabbat-schedule-periods";
import { filterDailyLearningByKeys } from "@/lib/daily-learning-catalog";
import { resolveViewIsoDate } from "@/lib/view-date";
import { chanukahDisplayLabel, dayOccasionCaption, erevOccasionTitle, isChagOnDate, isErevShabbatonDate, isOccasionScreenDay, preferredOccasionDayIndex, resolveOccasionCluster, resolveOccasionLabel } from "@/lib/sacred-occasion";
import type { HaftarahMinhag } from "@/lib/haftarah-minhag";
import { readJerusalemClock } from "@/lib/jerusalem-clock";
import {
  getLessonWorkspace,
  buildLessonDisplayItemsForIso,
  buildUpcomingLessonsScreen,
  lessonDisplayToAgendaRows,
  type LessonDisplayItem,
  type LessonsScreenDay
} from "@/lib/lessons";
import { listActiveMemorialsForDate } from "@/lib/memorial-db";
import type { MemorialRecord } from "@/lib/memorial-types";
import { getServiceDutyPlan, getServiceDutySettings } from "@/lib/service-duty-db";
import { formatDutyPersonName } from "@/lib/service-duty-queue";
import {
  SERVICE_DUTY_ROLES,
  wallSettingForRole,
  type ServiceDutyDisplayItem
} from "@/lib/service-duty-roles";
import { listCongregants } from "@/lib/congregant-db";
import { parashaOrChagLabel } from "@/lib/aliyah-slots";
import { buildAllMinyanPrayersBoard, type AllMinyanPrayersBoardData } from "@/lib/all-minyan-prayers";

export type DisplayViewParams = {
  synagogueId?: string | string[];
  /** מספר סידורי (1,2,…), שם מניין, או UUID — עדיף ל־`minyan` */
  minyan?: string | string[];
  minyanId?: string | string[];
  forceYaaleh?: string | string[];
  forceOmer?: string | string[];
  forceChanukah?: string | string[];
  forceAdditions?: string | string[];
  /** תצוגה מקדימה של אריח בודד, למשל forceTile=aneinu */
  forceTile?: string | string[];
  /** דריסת סגנון זמנית לתצוגה מקדימה, למשל style=royalBlue (לא משנה את ה-DB) */
  style?: string | string[];
  /** דריסת פלטה זמנית, למשל palette=inkIvory */
  palette?: string | string[];
  /** דריסת פונט זמנית, למשל font=bonaNova */
  font?: string | string[];
  /** תאריך תצוגה YYYY-MM-DD (מובייל: דפדוף בין ימים) */
  date?: string | string[];
};

export type DisplayTimeItemKind = "zman" | "prayer" | "lesson";

export type DisplayTimeSection = {
  title: string;
  items: Array<{ label: string; time: string; details?: string; kind: DisplayTimeItemKind }>;
};

export type DisplayPrayerSlot = { label: string; time: string; details: string; prayerType?: string };

export type DisplayShabbatAgendaDay = {
  day: 1 | 2 | 3;
  iso: string;
  title: string;
  weekdayChag: boolean;
  isChag: boolean;
  isSaturday: boolean;
  isLastDay: boolean;
  items: Array<{ itemTime: string | null; content: string }>;
};

export type DisplayShabbat = {
  parasha: string;
  /** יום טוב (גם כשחל בשבת) */
  isChag: boolean;
  /** שישי/שבת של אותו מועד */
  isShabbatWeekend: boolean;
  candleLighting: string | null;
  havdalah: string | null;
  candleLabel: string;
  havdalahLabel: string;
  prayers: Array<{ label: string; time: string }>;
  /** שבת מברכין לשבת המוצגת (אם רלוונטי) */
  mevarchimText: string | null;
  /** חנוכה בשבת/ביום המוצג בלוח השבת */
  chanukahText: string | null;
  /** לוח ידני שטוח (כל הימים לפי הסדר) — תאימות ולוח מלא */
  agenda: Array<{ itemTime: string | null; content: string }>;
  /** ימי שבתון עם תוכן; ערב יום 1 אינו יום נפרד */
  agendaDays: DisplayShabbatAgendaDay[];
  erevIso: string;
  preferredDay: 1 | 2 | 3;
  haftarah: HaftarahDisplay | null;
};

export type DisplayView = {
  style: DisplayStyle;
  palette: DisplayPalette;
  font: DisplayFont;
  synagogueId: string | null;
  synagogueName: string;
  minyanName: string | null;
  footerText: string | null;
  scheduleTimesListMode: ScheduleTimesListMode;
  screens: ScreenSetting[];
  dailyLearning: DailyLearningLine[];
  snapshot: DisplaySnapshot;
  /** שבת מברכין של שבת השבוע — להצגה במסך הראשי בשישי/שבת */
  shabbatMevarchimText: string | null;
  halacha: {
    title: string;
    text: string;
    source?: string;
    chapterNumber?: number;
    sectionNumber?: number;
    segments?: string[];
  } | null;
  prayerSchedule: DisplayPrayerSlot[];
  /** אחרי צאת הכוכבים התצוגה כבר על היום הבא — אלה תפילות היום האזרחי, כדי שערבית של הערב לא תיעלם */
  tonightPrayers: DisplayPrayerSlot[];
  timeSections: DisplayTimeSection[];
  /** תמיד כולל זמנים הלכתיים — למתג המובייל, בלי לשנות את הגדרת הגבאי לקיר */
  timeSectionsAll: DisplayTimeSection[];
  /** מסך «לוח זמנים מלא» עם בחירת זמנים נפרדת. null = לא הוגדרה, משתמשים בזמני המסך הראשי */
  fullScheduleSections: DisplayTimeSection[] | null;
  /** היום האזרחי לפיו נבנתה התצוגה */
  viewDate: string;
  shabbat: DisplayShabbat | null;
  bulletinItems: BulletinItem[];
  /** נוסח התפילה/הפטרה של המניין — לסידור במובייל */
  haftarahMinhag: HaftarahMinhag;
  /** שיעורי היום והמחר לתצוגה (מובייל / לוח מלא) */
  todayLessons: LessonDisplayItem[];
  tomorrowLessons: LessonDisplayItem[];
  /** מסך «שיעורים» — ימים קרובים עם מסגרות וקוביות */
  lessonsScreen: LessonsScreenDay[];
  /** הנצחות פעילות להיום (מסך קיר בלבד) */
  memorialsToday: MemorialRecord[];
  /** תורנויות שבת להצגה במסך ייעודי */
  serviceDuties: {
    title: string;
    items: ServiceDutyDisplayItem[];
  } | null;
  /** תפילות מרוכזות מכל האולמות — למסך מבואה */
  allMinyanPrayers: AllMinyanPrayersBoardData | null;
};

function agendaItemMinutes(itemTime: string | null | undefined): number | null {
  if (!itemTime) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(String(itemTime).trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function compareAgendaItemTimes(a: string | null | undefined, b: string | null | undefined): number {
  const am = agendaItemMinutes(a);
  const bm = agendaItemMinutes(b);
  if (am == null && bm == null) return 0;
  if (am == null) return -1;
  if (bm == null) return 1;
  return am - bm;
}

function slotsFromAgendaRows(rows: Array<{ label: string; time: string }>): DisplayPrayerSlot[] {
  return rows.map((row) => ({
    label: row.label,
    time: row.time,
    details: "",
    prayerType: row.label
  }));
}

function mergeAgendaIntoSlots(base: DisplayPrayerSlot[], extra: Array<{ label: string; time: string }>): DisplayPrayerSlot[] {
  const out = [...base];
  for (const row of extra) {
    const duplicate = out.some(
      (item) =>
        item.time === row.time &&
        (item.label === row.label || (/מנחה/.test(item.label) && /מנחה/.test(row.label)))
    );
    if (duplicate) continue;
    out.push({ label: row.label, time: row.time, details: "", prayerType: row.label });
  }
  return out;
}

function applyPublishedAgendaToDaySlots(
  settingsSlots: DisplayPrayerSlot[],
  agendaDays: DisplayShabbatAgendaDay[],
  erevIso: string,
  iso: string
): DisplayPrayerSlot[] {
  const agendaRows = agendaTimedRowsForIso(agendaDays, erevIso, iso);
  if (!agendaRows.length) return settingsSlots;
  return iso === erevIso ? mergeAgendaIntoSlots(settingsSlots, agendaRows) : slotsFromAgendaRows(agendaRows);
}

function singleQueryParam(value: string | string[] | undefined | null): string | null {
  if (value == null) return null;
  const raw = Array.isArray(value) ? value[0] : value;
  const s = String(raw ?? "").trim();
  return s.length ? s : null;
}

/** synagogueId מה־URL, אחרת מה־cookie / ברירת מחדל — בלי זה אין תפילות בלוח. */
export async function resolveSynagogueId(params: DisplayViewParams): Promise<string | null> {
  const fromQuery = singleQueryParam(params.synagogueId);
  if (fromQuery) return fromQuery;
  try {
    const cookieStore = await cookies();
    const fromCookie = cookieStore.get("synagogue_id")?.value?.trim();
    if (fromCookie) return fromCookie;
  } catch {
    /* cookies() לא זמין מחוץ ל־request */
  }
  const fromEnv = process.env.NEXT_PUBLIC_DEFAULT_SYNAGOGUE_ID?.trim();
  return fromEnv || null;
}

/** יום בשבוע (0=ראשון … 6=שבת) מתאריך אזרחי YYYY-MM-DD — בלי תלות ב־timezone של השרת. */
function jsWeekdayFromIsoDate(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
}

function fastZmanItems(snap: DisplaySnapshot) {
  const items: Array<{ label: string; time: string; kind: "zman" }> = [];
  if (snap.fastStart) items.push({ label: FAST_START_LABEL, time: snap.fastStart, kind: "zman" });
  if (snap.fastEnd) items.push({ label: FAST_END_LABEL, time: snap.fastEnd, kind: "zman" });
  return items;
}

/** בצום ציבורי: אם הגבאי לא הוסיף את המסך — מזריקים אחרי הראשי. כיבוי במפורש נשמר. */
function withFastDayScreen(screens: ScreenSetting[], isFastDay: boolean): ScreenSetting[] {
  if (!isFastDay) return screens;
  if (screens.some((screen) => screen.screenKey === "fast")) return screens;
  const afterMain = screens.findIndex((screen) => screen.screenKey === "main");
  const insertAt = afterMain >= 0 ? afterMain + 1 : 0;
  const next = [...screens];
  next.splice(insertAt, 0, {
    screenKey: "fast",
    sortOrder: insertAt + 1,
    durationSeconds: 16,
    enabled: true
  });
  return next;
}

/** מסך הנצחות תמיד ברשימה ומופעל — ההצגה בפועל לפי תוכן היום */
function withMemorialScreen(screens: ScreenSetting[]): ScreenSetting[] {
  const existing = screens.find((screen) => screen.screenKey === "memorial");
  if (existing) {
    return screens.map((screen) =>
      screen.screenKey === "memorial" ? { ...screen, enabled: true } : screen
    );
  }
  return [
    ...screens,
    {
      screenKey: "memorial",
      sortOrder: screens.length + 1,
      durationSeconds: 20,
      enabled: true
    }
  ];
}

const ALLOWED_STYLES: DisplayStyle[] = [...DISPLAY_STYLES];

/**
 * בונה את כל הנתונים הדרושים לתצוגה (`/display` ו־`/m/display`) ממקור אחד —
 * כדי שתצוגת הקיר ותצוגת המובייל יישארו מסונכרנות לחלוטין.
 */
export async function buildDisplayView(params: DisplayViewParams): Promise<DisplayView> {
  const synagogueId = await resolveSynagogueId(params);
  const minyanSelector = singleQueryParam(params.minyan) ?? singleQueryParam(params.minyanId);

  const jerusalemTodayIso = toIsoDateJerusalem();
  const requestedIso = resolveViewIsoDate(singleQueryParam(params.date), jerusalemTodayIso);

  // נשלף קודם את הגדרות בית הכנסת כדי לקבל את המיקום, ואז נחשב את הזמנים לפיו.
  const displayConfig = await getDisplayConfig(synagogueId, minyanSelector);
  const location = displayConfig.location;
  const snapshotOptions = { location, haftarahMinhag: displayConfig.haftarahMinhag };

  const seedSnap = await getDisplaySnapshot(requestedIso, snapshotOptions);
  /** אחרי צאת הכוכבים — היום בתצוגה מתגלגל ליום ההלכתי, לא נשארים על שם החג/הצום שנגמר. */
  const todayIsoDate =
    requestedIso === jerusalemTodayIso ? seedSnap.liturgicalIso || requestedIso : requestedIso;
  const tomorrowIsoDate = getTomorrowIsoDateFrom(todayIsoDate);
  const tonightIsoDate = requestedIso === jerusalemTodayIso && todayIsoDate !== requestedIso ? requestedIso : null;

  const todaySundayIso = addDaysIsoDate(todayIsoDate, -jsWeekdayFromIsoDate(todayIsoDate));
  const tomorrowSundayIso = addDaysIsoDate(tomorrowIsoDate, -jsWeekdayFromIsoDate(tomorrowIsoDate));
  const tonightSundayIso = tonightIsoDate
    ? addDaysIsoDate(tonightIsoDate, -jsWeekdayFromIsoDate(tonightIsoDate))
    : null;
  const extraSundayIsos: string[] = [];
  if (settingsNeedSundayZmanim(displayConfig.prayerSettings)) {
    for (const iso of [todaySundayIso, tomorrowSundayIso, tonightSundayIso]) {
      if (!iso) continue;
      if (iso !== todayIsoDate && iso !== tomorrowIsoDate && iso !== tonightIsoDate && !extraSundayIsos.includes(iso)) {
        extraSundayIsos.push(iso);
      }
    }
  }

  const extraSundayPromise =
    extraSundayIsos.length === 0
      ? Promise.resolve([] as DisplaySnapshot[])
      : Promise.all(
          extraSundayIsos.map((iso) =>
            getDisplaySnapshot(iso, { omitDailyLearning: true, lockCivilIso: true, ...snapshotOptions })
          )
        );

  const [
    [snapshot, tomorrowSnapshot, publicData, bulletinItems, shabbatAgendaItems, tonightSnapshot, lessonsWorkspace],
    sundaySnaps,
    memorialsResult
  ] = await Promise.all([
    Promise.all([
      seedSnap.liturgicalIso === todayIsoDate
        ? Promise.resolve(seedSnap)
        : getDisplaySnapshot(todayIsoDate, snapshotOptions),
      getDisplaySnapshot(tomorrowIsoDate, { omitDailyLearning: true, lockCivilIso: true, ...snapshotOptions }),
      getPublicHomeData(synagogueId, { todayIso: todayIsoDate }),
      getPublishedBulletinItems(synagogueId),
      getPublishedShabbatAgendaItems(displayConfig.minyanId),
      tonightIsoDate
        ? getDisplaySnapshot(tonightIsoDate, { omitDailyLearning: true, lockCivilIso: true, ...snapshotOptions })
        : Promise.resolve(null),
      synagogueId ? getLessonWorkspace(synagogueId) : Promise.resolve({ series: [], lessons: [] })
    ]),
    extraSundayPromise,
    synagogueId
      ? listActiveMemorialsForDate(synagogueId, todayIsoDate)
      : Promise.resolve({ rows: [] as MemorialRecord[], error: null as string | null })
  ]);
  const memorialsToday = memorialsResult.rows;
  const publishedLessonSeries = lessonsWorkspace.series.filter((s) => s.published);
  const publishedLessons = lessonsWorkspace.lessons.filter((l) => l.published);
  const lessonsForIso = (iso: string) =>
    buildLessonDisplayItemsForIso(publishedLessonSeries, publishedLessons, iso);
  const todayLessons = lessonsForIso(todayIsoDate);
  const tomorrowLessons = lessonsForIso(tomorrowIsoDate);
  const clock = readJerusalemClock();
  const lessonsScreen = buildUpcomingLessonsScreen(publishedLessonSeries, publishedLessons, todayIsoDate, {
    horizonDays: 7,
    nowMinutes: clock.hour * 60 + clock.minute,
    showPrice: displayConfig.lessonsShowPrice
  });

  const styleOverrideRaw = singleQueryParam(params.style);
  const styleOverride = ALLOWED_STYLES.find((s) => s === styleOverrideRaw) ?? null;
  const effectiveStyle = styleOverride ?? displayConfig.displayStyle;
  const paletteOverrideRaw = singleQueryParam(params.palette);
  const effectivePalette = resolveDisplayPalette(
    effectiveStyle,
    isDisplayPalette(paletteOverrideRaw) ? paletteOverrideRaw : displayConfig.displayPalette
  );
  const fontOverrideRaw = singleQueryParam(params.font);
  const effectiveFont = isDisplayFont(fontOverrideRaw)
    ? fontOverrideRaw
    : resolveDisplayFont(displayConfig.displayFont);

  const todayJsDay = jsWeekdayFromIsoDate(todayIsoDate);

  const zmanimByIso = (iso: string): Record<string, string> => {
    if (iso === todayIsoDate) return snapshot.zmanimSourceTimes;
    if (iso === tomorrowIsoDate) return tomorrowSnapshot.zmanimSourceTimes;
    if (iso === tonightIsoDate && tonightSnapshot) return tonightSnapshot.zmanimSourceTimes;
    const extraIndex = extraSundayIsos.indexOf(iso);
    if (extraIndex >= 0) return sundaySnaps[extraIndex]?.zmanimSourceTimes ?? snapshot.zmanimSourceTimes;
    return snapshot.zmanimSourceTimes;
  };

  const fridayAgendaMinchaTime = erevMinchaTimeFromShabbatAgenda(shabbatAgendaItems);
  const prayerScheduleForIso = (iso: string, daySnapshot: DisplaySnapshot) => {
    const jsDay = jsWeekdayFromIsoDate(iso);
    const nextIso = addDaysIsoDate(iso, 1);
    return applyFridayAgendaMinchaTime(
      buildPrayerScheduleForDay(
        displayConfig.prayerSettings,
        daySnapshot.zmanimSourceTimes,
        jsDay,
        jsDay === 6,
        daySnapshot.parashaCatalogKey,
        zmanimByIso(addDaysIsoDate(iso, -jsDay)),
        displayConfig.parashaCatalog,
        {
          treatAsErev: isErevShabbatonDate(iso),
          isChag: isChagOnDate(nextIso),
          isChagDay: isChagOnDate(iso)
        }
      ),
      isErevShabbatonDate(iso),
      fridayAgendaMinchaTime,
      isChagOnDate(nextIso)
    );
  };
  const prayerSchedule = prayerScheduleForIso(todayIsoDate, snapshot);
  const tomorrowPrayerSchedule = prayerScheduleForIso(tomorrowIsoDate, tomorrowSnapshot);
  const tonightPrayerSchedule =
    tonightIsoDate && tonightSnapshot ? prayerScheduleForIso(tonightIsoDate, tonightSnapshot) : [];

  const forceYaalehRaw = singleQueryParam(params.forceYaaleh);
  const forceYaaleh = forceYaalehRaw === "1" || forceYaalehRaw === "true";
  const forceOmerRaw = singleQueryParam(params.forceOmer);
  const forceOmer = forceOmerRaw === "1" || forceOmerRaw === "true";
  const forceChanukahRaw = singleQueryParam(params.forceChanukah);
  const forceChanukah = forceChanukahRaw === "1" || forceChanukahRaw === "true";
  const forceAdditionsRaw = singleQueryParam(params.forceAdditions);
  const forceAdditions = forceAdditionsRaw === "1" || forceAdditionsRaw === "true";
  const forceTileRaw = Array.isArray(params.forceTile)
    ? params.forceTile
    : params.forceTile
      ? [params.forceTile]
      : [];
  const forceTileKeys = forceTileRaw.flatMap((value) => String(value).split(/[,+|]/));
  const forcedTiles = previewTilesFromKeys(forceTileKeys);
  const displaySnapshot =
    forceYaaleh || forceOmer || forceChanukah || forceAdditions || forcedTiles.length
      ? {
          ...snapshot,
          ...(forceYaaleh ? { amidahAdditionText: "יעלה ויבוא" as const } : {}),
          ...(forceOmer
            ? {
                omerText: "היום שלושה עשר יום שהם שבוע אחד ושישה ימים בעומר",
                omerShortText: formatOmerShortLabel(13)
              }
            : {}),
          ...(forceChanukah
            ? {
                chanukahText: "חנוכה · נר ג׳",
                chanukahScreenTitle: "נר שלישי של חנוכה",
                chanukahLitCandles: 3
              }
            : {}),
          ...(forceAdditions
            ? { liturgicalTiles: PREVIEW_LITURGICAL_TILES }
            : forcedTiles.length
              ? { liturgicalTiles: forcedTiles }
              : {})
        }
      : snapshot;

  const shabbatScreenEnabled = displayConfig.screens.some(
    (screen) => screen.screenKey === "shabbat" && screen.enabled
  );

  const daysUntilSaturday = (6 - todayJsDay + 7) % 7;
  const saturdayIso = addDaysIsoDate(todayIsoDate, daysUntilSaturday);
  const fridayIso = addDaysIsoDate(saturdayIso, -1);

  const allMinyanPrayersScreenEnabled = displayConfig.screens.some(
    (screen) => screen.screenKey === "allMinyanPrayers" && screen.enabled
  );
  let allMinyanPrayers: DisplayView["allMinyanPrayers"] = null;
  if (allMinyanPrayersScreenEnabled && synagogueId) {
    allMinyanPrayers = await buildAllMinyanPrayersBoard({
      synagogueId,
      hubMinyanId: displayConfig.isHub ? displayConfig.minyanId : null,
      viewIso: todayIsoDate,
      snapshot: displaySnapshot,
      synagogueName: displayConfig.synagogueName
    });
  }

  const serviceDutiesScreenEnabled = displayConfig.screens.some(
    (screen) => screen.screenKey === "serviceDuties" && screen.enabled
  );
  let serviceDuties: DisplayView["serviceDuties"] = null;
  if (serviceDutiesScreenEnabled && synagogueId && displayConfig.minyanId) {
    const [settingsRes, planRes, congregantsRes] = await Promise.all([
      getServiceDutySettings(displayConfig.minyanId),
      getServiceDutyPlan(synagogueId, displayConfig.minyanId, saturdayIso),
      listCongregants(synagogueId)
    ]);
    const settings = settingsRes.settings;
    const plan = planRes.plan;
    if (settings && plan) {
      const byId = new Map((congregantsRes.rows ?? []).map((c) => [c.id, c]));
      const items: ServiceDutyDisplayItem[] = [];
      for (const role of SERVICE_DUTY_ROLES) {
        if (!wallSettingForRole(settings, role.key)) continue;
        const slot = plan.slots.find((s) => s.roleKey === role.key);
        if (!slot) continue;
        const congregant = slot.congregantId ? byId.get(slot.congregantId) : null;
        const name = formatDutyPersonName(congregant, slot.guestName, settings.wallNameStyle);
        if (!name) continue;
        items.push({ roleKey: role.key, label: role.label, name });
      }
      if (items.length) {
        const parasha = parashaOrChagLabel(saturdayIso);
        serviceDuties = {
          title: parasha ? `תורנויות · ${parasha}` : "תורנויות השבת",
          items
        };
      }
    }
  }
  const cluster = resolveOccasionCluster(todayIsoDate);
  const todayIsWeekdayChag = isChagOnDate(todayIsoDate) && todayJsDay !== 5 && todayJsDay !== 6;
  const titleIso =
    cluster.days.find((day) => isChagOnDate(day.iso))?.iso ??
    cluster.days.find((day) => day.isSaturday)?.iso ??
    saturdayIso;
  const occasionIso = todayIsWeekdayChag ? todayIsoDate : titleIso;
  const occasionScreenActive = isOccasionScreenDay(todayIsoDate);
  const leyningIso = cluster.days.find((day) => day.isSaturday)?.iso ?? occasionIso;
  const leyningItem = await fetchHebcalLeyningForDate(leyningIso);
  const haftarah = resolveHaftarahDisplay(leyningItem, displayConfig.haftarahMinhag);
  displaySnapshot.haftarah = haftarah;

  // שבת מברכין נקבעת לפי אירועי יום השבת (לא שישי).
  let saturdayEvents: string[] = [];
  let fridaySnapshot: DisplaySnapshot | null = null;
  let saturdaySnapshot: DisplaySnapshot | null = null;
  let erevSnapshot: DisplaySnapshot | null = null;
  let lastDaySnapshot: DisplaySnapshot | null = null;

  const lastClusterIso = cluster.days[cluster.days.length - 1]?.iso ?? saturdayIso;

  if (shabbatScreenEnabled) {
    const extraIsos = [cluster.erevIso, lastClusterIso].filter(
      (iso) => iso !== fridayIso && iso !== saturdayIso && iso !== todayIsoDate && iso !== tomorrowIsoDate
    );
    const uniqueExtra = [...new Set(extraIsos)];
    const [friSnap, satSnap, extraSnaps] = await Promise.all([
      getDisplaySnapshot(fridayIso, { omitDailyLearning: true, lockCivilIso: true, ...snapshotOptions }),
      getDisplaySnapshot(saturdayIso, { omitDailyLearning: true, lockCivilIso: true, ...snapshotOptions }),
      Promise.all(
        uniqueExtra.map((iso) =>
          getDisplaySnapshot(iso, { omitDailyLearning: true, lockCivilIso: true, ...snapshotOptions })
        )
      )
    ]);
    fridaySnapshot = friSnap;
    saturdaySnapshot = satSnap;
    saturdayEvents = saturdaySnapshot.sourceEvents;
    const extraByIso = new Map(uniqueExtra.map((iso, index) => [iso, extraSnaps[index] ?? null]));
    const snapFor = (iso: string): DisplaySnapshot | null => {
      if (iso === todayIsoDate) return snapshot;
      if (iso === tomorrowIsoDate) return tomorrowSnapshot;
      if (iso === fridayIso) return fridaySnapshot;
      if (iso === saturdayIso) return saturdaySnapshot;
      return extraByIso.get(iso) ?? null;
    };
    erevSnapshot = snapFor(cluster.erevIso);
    lastDaySnapshot = snapFor(lastClusterIso);
  } else if (todayJsDay === 6) {
    saturdayEvents = snapshot.sourceEvents;
  } else if (todayJsDay === 5) {
    saturdayEvents = tomorrowSnapshot.sourceEvents;
  } else {
    saturdayEvents = [];
  }

  const weekMevarchimText = resolveShabbatMevarchimText(saturdayEvents);
  const shabbatMevarchimText =
    weekMevarchimText && (todayJsDay === 5 || todayJsDay === 6) ? weekMevarchimText : null;

  let shabbat: DisplayShabbat | null = null;
  if (shabbatScreenEnabled && occasionScreenActive) {
    const viewingErev = isErevShabbatonDate(todayIsoDate);
    const occasionLabel = viewingErev
      ? erevOccasionTitle(todayIsoDate)
      : resolveOccasionLabel(occasionIso) ||
        (todayIsWeekdayChag ? displaySnapshot.parasha : saturdaySnapshot?.parasha) ||
        displaySnapshot.parasha;
    const isChag = cluster.days.some((day) => isChagOnDate(day.iso)) || isChagOnDate(occasionIso);
    const isShabbatWeekend = todayJsDay === 5 || todayJsDay === 6 || cluster.days.some((day) => day.isSaturday);
    const firstDayIsChag = cluster.days[0] ? isChagOnDate(cluster.days[0].iso) : isChag;
    const lastDayIsSaturday = Boolean(cluster.days[cluster.days.length - 1]?.isSaturday);
    const firstDayIso = cluster.days[0]?.iso ?? saturdayIso;
    const firstDaySnapshot =
      firstDayIso === todayIsoDate
        ? snapshot
        : firstDayIso === tomorrowIsoDate
          ? tomorrowSnapshot
          : firstDayIso === saturdayIso
            ? saturdaySnapshot
            : firstDayIso === fridayIso
              ? fridaySnapshot
              : firstDayIso === lastClusterIso
                ? lastDaySnapshot
                : saturdaySnapshot;
    const publishedAgenda = shabbatAgendaItems.filter((item) => item.content.trim());
    const maxFilled = Math.max(0, ...publishedAgenda.map((item) => item.occasionDay));
    const maxDay = Math.min(3, Math.max(cluster.days.length, maxFilled));
    const agendaDays: DisplayShabbatAgendaDay[] = [];
    for (let day = 1; day <= maxDay; day += 1) {
      const meta = cluster.days[day - 1];
      const dayItems = publishedAgenda.filter((item) => item.occasionDay === day);
      if (!dayItems.length) continue;
      const dayIso = meta?.iso ?? "";
      const lessonRows = dayIso
        ? lessonDisplayToAgendaRows(lessonsForIso(dayIso))
        : [];
      // ערב יום א׳: שיעורי ערב היום הראשון (erevIso) נכנסים ליום 1
      const erevLessonRows =
        day === 1 && cluster.erevIso
          ? lessonDisplayToAgendaRows(lessonsForIso(cluster.erevIso))
          : [];
      const mergedItems = [
        ...dayItems.map((item) => ({ itemTime: item.itemTime, content: item.content })),
        ...erevLessonRows.map((row) => ({ itemTime: row.itemTime, content: row.content })),
        ...lessonRows.map((row) => ({ itemTime: row.itemTime, content: row.content }))
      ];
      // שיעורים מצורפים בסוף — ממיינים לפי שעה כדי שיישבו ליד פריטי הלוח הידני
      mergedItems.sort((a, b) => compareAgendaItemTimes(a.itemTime, b.itemTime));
      // אם אין לוח ידני ליום אבל יש שיעורים — עדיין מציגים את היום
      if (!mergedItems.length) continue;
      agendaDays.push({
        day: day as 1 | 2 | 3,
        iso: dayIso,
        title: meta?.title ?? "",
        weekdayChag: meta?.weekdayChag ?? false,
        isChag: meta?.isChag ?? false,
        isSaturday: meta?.isSaturday ?? false,
        isLastDay: meta ? meta.isLastDay : day === maxFilled,
        items: mergedItems
      });
    }
    const lastDayIsChag = Boolean(cluster.days[cluster.days.length - 1]?.isChag);
    const candleIsAlsoShabbat = isShabbatWeekend || jsWeekdayFromIsoDate(cluster.erevIso) === 5;
    const saturdayMeta = cluster.days.find((day) => day.isSaturday);
    const shabbatChanukahText =
      (saturdayMeta ? chanukahDisplayLabel(saturdayMeta.iso) : null) ||
      cluster.days.map((day) => chanukahDisplayLabel(day.iso)).find((label) => Boolean(label)) ||
      null;
    shabbat = {
      parasha: occasionLabel,
      isChag,
      isShabbatWeekend,
      candleLighting: (erevSnapshot ?? fridaySnapshot ?? displaySnapshot).candleLighting,
      havdalah: (lastDaySnapshot ?? saturdaySnapshot ?? displaySnapshot).havdalah,
      candleLabel: firstDayIsChag
        ? candleIsAlsoShabbat
          ? "כניסת שבת וחג"
          : "כניסת החג"
        : "כניסת שבת",
      havdalahLabel: lastDayIsSaturday
        ? lastDayIsChag
          ? "צאת שבת וחג"
          : "צאת שבת"
        : "צאת החג",
      prayers: (erevSnapshot ?? fridaySnapshot) && (firstDaySnapshot ?? saturdaySnapshot)
        ? buildShabbatPrayerSchedule(
            displayConfig.prayerSettings,
            (erevSnapshot ?? fridaySnapshot)!.zmanimSourceTimes,
            (firstDaySnapshot ?? saturdaySnapshot)!.zmanimSourceTimes,
            firstDayIsChag
          )
        : [],
      mevarchimText: weekMevarchimText,
      chanukahText: shabbatChanukahText,
      agenda: publishedAgenda.map((item) => ({
        itemTime: item.itemTime,
        content: item.content
      })),
      agendaDays,
      erevIso: cluster.erevIso,
      preferredDay: preferredOccasionDayIndex(todayIsoDate, cluster),
      haftarah
    };
    if (fridayAgendaMinchaTime) {
      shabbat.prayers = shabbat.prayers.map((row) =>
        /מנחה/.test(row.label) && /ערב/.test(row.label) ? { ...row, time: fridayAgendaMinchaTime } : row
      );
    }
  }

  const todaySlots =
    shabbat?.agendaDays.length
      ? applyPublishedAgendaToDaySlots(prayerSchedule, shabbat.agendaDays, shabbat.erevIso, todayIsoDate)
      : prayerSchedule;
  const tomorrowSlots =
    shabbat?.agendaDays.length
      ? applyPublishedAgendaToDaySlots(tomorrowPrayerSchedule, shabbat.agendaDays, shabbat.erevIso, tomorrowIsoDate)
      : tomorrowPrayerSchedule;
  const tonightSlots =
    tonightIsoDate && shabbat?.agendaDays.length
      ? applyPublishedAgendaToDaySlots(tonightPrayerSchedule, shabbat.agendaDays, shabbat.erevIso, tonightIsoDate)
      : tonightPrayerSchedule;

  const todayZmanimItems = [
    ...fastZmanItems(snapshot),
    ...buildZmanimRows(snapshot.zmanimSourceTimes, displayConfig.scheduleZmanimKeys).map((row) => ({
      label: row.label,
      time: row.time,
      kind: "zman" as const
    }))
  ];
  const tomorrowZmanimItems = [
    ...fastZmanItems(tomorrowSnapshot),
    ...buildZmanimRows(tomorrowSnapshot.zmanimSourceTimes, displayConfig.scheduleZmanimKeys).map((row) => ({
      label: row.label,
      time: row.time,
      kind: "zman" as const
    }))
  ];
  const todayPrayerItems = todaySlots.map((row) => ({
    label: row.label,
    time: row.time,
    details: row.details,
    kind: "prayer" as const
  }));
  const tomorrowPrayerItems = tomorrowSlots.map((row) => ({
    label: row.label,
    time: row.time,
    details: row.details,
    kind: "prayer" as const
  }));
  const todayLessonItems = todayLessons.map((row) => ({
    label: row.label,
    time: row.time,
    details: row.details,
    kind: "lesson" as const
  }));
  const tomorrowLessonItems = tomorrowLessons.map((row) => ({
    label: row.label,
    time: row.time,
    details: row.details,
    kind: "lesson" as const
  }));
  const includeZmanimInTimesList = displayConfig.scheduleTimesListMode !== "prayers_only";
  const includePrayersInTimesList = displayConfig.scheduleShowPrayers !== false;
  const includeLessonsInTimesList = displayConfig.scheduleShowLessons === true;
  const timeSectionsAll: DisplayTimeSection[] = [
    {
      title: `היום (${dayOccasionCaption(todayIsoDate)})`,
      items: [...todayZmanimItems, ...todayPrayerItems]
    },
    {
      title: `מחר (${dayOccasionCaption(tomorrowIsoDate)})`,
      items: [...tomorrowZmanimItems, ...tomorrowPrayerItems]
    }
  ];
  const mainDayItems = (
    daySnapshot: DisplaySnapshot,
    zmanimItems: typeof todayZmanimItems,
    prayerItems: typeof todayPrayerItems,
    lessonItems: typeof todayLessonItems
  ) => [
    ...(includeZmanimInTimesList ? zmanimItems : fastZmanItems(daySnapshot)),
    ...(includePrayersInTimesList ? prayerItems : []),
    ...(includeLessonsInTimesList ? lessonItems : [])
  ];
  const timeSections: DisplayTimeSection[] = [
    {
      title: timeSectionsAll[0].title,
      items: mainDayItems(snapshot, todayZmanimItems, todayPrayerItems, todayLessonItems)
    },
    {
      title: timeSectionsAll[1].title,
      items: mainDayItems(tomorrowSnapshot, tomorrowZmanimItems, tomorrowPrayerItems, tomorrowLessonItems)
    }
  ];
  const fullShowPrayers = displayConfig.fullScheduleShowPrayers;
  const fullShowLessons = displayConfig.fullScheduleShowLessons;
  /** «רק זמנים» בלי בחירה נפרדת — לוקחים את הזמנים שסומנו למסך הראשי */
  const fullScheduleKeys =
    displayConfig.fullScheduleZmanimKeys ?? (fullShowPrayers ? null : displayConfig.scheduleZmanimKeys);
  const fullScheduleDay = (
    daySnapshot: DisplaySnapshot,
    prayerItems: typeof todayPrayerItems,
    lessonItems: typeof todayLessonItems,
    keys: string[]
  ) => [
    ...fastZmanItems(daySnapshot),
    ...buildZmanimRows(daySnapshot.zmanimSourceTimes, keys).map((row) => ({
      label: row.label,
      time: row.time,
      kind: "zman" as const
    })),
    ...(fullShowPrayers ? prayerItems : []),
    ...(fullShowLessons ? lessonItems : [])
  ];
  const withLessonsIfNeeded = (
    base: DisplayTimeSection[],
    todayExtra: typeof todayLessonItems,
    tomorrowExtra: typeof tomorrowLessonItems
  ): DisplayTimeSection[] =>
    fullShowLessons
      ? [
          { title: base[0].title, items: [...base[0].items, ...todayExtra] },
          { title: base[1].title, items: [...base[1].items, ...tomorrowExtra] }
        ]
      : base;
  const fullScheduleSections: DisplayTimeSection[] | null = fullScheduleKeys
    ? [
        {
          title: timeSectionsAll[0].title,
          items: fullScheduleDay(snapshot, todayPrayerItems, todayLessonItems, fullScheduleKeys)
        },
        {
          title: timeSectionsAll[1].title,
          items: fullScheduleDay(tomorrowSnapshot, tomorrowPrayerItems, tomorrowLessonItems, fullScheduleKeys)
        }
      ]
    : fullShowLessons
      ? withLessonsIfNeeded(timeSections, todayLessonItems, tomorrowLessonItems)
      : null;

  return {
    style: effectiveStyle,
    palette: effectivePalette,
    font: effectiveFont,
    synagogueId,
    synagogueName: displayConfig.synagogueName,
    minyanName: displayConfig.minyanName,
    footerText: displayConfig.footerText,
    scheduleTimesListMode: displayConfig.scheduleTimesListMode,
    screens: withMemorialScreen(withFastDayScreen(displayConfig.screens, Boolean(displaySnapshot.fastName))),
    dailyLearning: filterDailyLearningByKeys(snapshot.dailyLearning, displayConfig.dailyLearningKeys),
    snapshot: displaySnapshot,
    shabbatMevarchimText,
    halacha: publicData.halacha
      ? {
          title: publicData.halacha.title,
          text: publicData.halacha.text,
          source: publicData.halacha.source,
          chapterNumber: publicData.halacha.chapterNumber,
          sectionNumber: publicData.halacha.sectionNumber,
          segments: publicData.halacha.segments
        }
      : null,
    prayerSchedule: todaySlots,
    tonightPrayers: tonightSlots,
    timeSections,
    timeSectionsAll,
    fullScheduleSections,
    viewDate: todayIsoDate,
    shabbat,
    bulletinItems,
    haftarahMinhag: displayConfig.haftarahMinhag,
    todayLessons,
    tomorrowLessons,
    lessonsScreen,
    memorialsToday,
    serviceDuties,
    allMinyanPrayers
  };
}
