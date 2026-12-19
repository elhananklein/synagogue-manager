import { getSupabaseAdminClient, getSupabaseServerClient } from "@/lib/supabase-server";
import { DEFAULT_SCHEDULE_ZMANIM_KEYS, sanitizeScheduleZmanimKeys } from "@/lib/zmanim-catalog";
import { DEFAULT_DAILY_LEARNING_KEYS, resolveDailyLearningKeys } from "@/lib/daily-learning-catalog";
import { getParashaPrayerCatalog } from "@/lib/parasha-prayer-catalog-db";
import type { ParashaPrayerCatalogRow } from "@/lib/parasha-prayer-catalog";
import {
  normalizeDisplayStyle,
  resolveDisplayPalette,
  type DisplayPalette,
  type DisplayStyle
} from "@/lib/display-theme";
import { resolveDisplayFont, type DisplayFont } from "@/lib/display-font";
import { resolveHaftarahMinhag, type HaftarahMinhag } from "@/lib/haftarah-minhag";

export type { DisplayPalette, DisplayStyle } from "@/lib/display-theme";
export type { HaftarahMinhag } from "@/lib/haftarah-minhag";

type MinyanRow = {
  id: string;
  name: string;
  display_style: string;
  display_palette?: string | null;
  display_font?: string | null;
  haftarah_minhag?: string | null;
  schedule_times_list?: string | null;
  schedule_zmanim_keys?: string[] | null;
  daily_learning_keys?: string[] | null;
  display_footer_text?: string | null;
  is_unnamed?: boolean | null;
  is_hub?: boolean | null;
};

const MINYAN_DISPLAY_FIELDS =
  "id, name, display_style, display_palette, display_font, haftarah_minhag, schedule_times_list, schedule_zmanim_keys, daily_learning_keys, display_footer_text, is_unnamed, is_hub";
const MINYAN_DISPLAY_FIELDS_BASE =
  "id, name, display_style, display_palette, display_font, haftarah_minhag, schedule_times_list, schedule_zmanim_keys, daily_learning_keys, display_footer_text";

/** UUID של Supabase — לא לבלבל עם מספר סידורי כמו "12" (אין מקפים). */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(s: string) {
  return UUID_RE.test(s.trim());
}

function isOrdinalToken(s: string) {
  return /^\d+$/.test(s.trim());
}

export type MobileMinyanOption = {
  index: number;
  name: string;
  id?: string | null;
};

export async function listActiveMinyanim(synagogueId: string): Promise<MobileMinyanOption[]> {
  const supabase = getSupabaseAdminClient() ?? getSupabaseServerClient();
  if (!supabase || !synagogueId.trim()) return [];
  const withFlags = await supabase
    .from("minyanim")
    .select("id, name, is_unnamed")
    .eq("synagogue_id", synagogueId)
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  const listRes =
    withFlags.error && /is_unnamed/i.test(withFlags.error.message)
      ? await supabase
          .from("minyanim")
          .select("id, name")
          .eq("synagogue_id", synagogueId)
          .eq("is_active", true)
          .order("created_at", { ascending: true })
      : withFlags;
  if (listRes.error || !listRes.data?.length) return [];
  return listRes.data.map((row, i) => {
    const raw = typeof row.name === "string" ? row.name : "";
    const unnamed = Boolean((row as { is_unnamed?: boolean }).is_unnamed) || !raw.trim();
    return {
      index: i + 1,
      id: typeof row.id === "string" ? row.id : null,
      name: unnamed ? `מניין ${i + 1}` : raw.trim()
    };
  });
}

export function resolveMinyanOrdinal(
  options: MobileMinyanOption[],
  selector: string | null | undefined,
  currentName?: string | null
) {
  if (!options.length) return 1;
  const token = selector?.trim() ?? "";
  if (isOrdinalToken(token)) {
    const n = Number.parseInt(token, 10);
    if (n >= 1 && n <= options.length) return n;
  }
  const byName = options.find(
    (item) => item.name === token || (currentName && item.name === currentName.trim())
  );
  return byName?.index ?? 1;
}

export type ScreenKey =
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

export type HavdalahMode = "tzeit" | "minutes";

/**
 * מיקום ומנהג פר-בית-כנסת לחישוב זמנים.
 * כש-latitude/longitude ריקים — הקוד נופל חזרה לירושלים (תאימות לאחור).
 */
export type SynagogueZmanimLocation = {
  locality: string | null;
  latitude: number | null;
  longitude: number | null;
  elevation: number | null;
  timezone: string;
  candleLightingMinutes: number;
  havdalahMode: HavdalahMode;
  havdalahMinutes: number;
};

export const DEFAULT_ZMANIM_LOCATION: SynagogueZmanimLocation = {
  locality: null,
  latitude: null,
  longitude: null,
  elevation: null,
  timezone: "Asia/Jerusalem",
  candleLightingMinutes: 40,
  havdalahMode: "tzeit",
  havdalahMinutes: 72
};
export type PrayerType =
  | "סליחות"
  | "שחרית"
  | "מנחה"
  | "ערבית"
  | "מנחה ערב שבת"
  | "שחרית שבת"
  | "מנחה שבת"
  | "ערבית מוצ'ש";

export type PrayerSetting = {
  category: "weekday" | "shabbat";
  prayerType: PrayerType;
  daysOfWeek: number[];
  mode: "fixed" | "relative" | "parasha";
  fixedTime: string | null;
  zmanAnchor: string | null;
  offsetMinutes: number | null;
  roundMode: "none" | "up" | "down";
  /** מפתח פרשה כמו ב־Hebcal (עברית); רק כש־mode === "parasha" */
  parashaKey: string | null;
  /** יחסית לזמן יום: לקבע לפי יום ראשון לכל השבוע (מנחה/ערבית) */
  lockToSunday: boolean;
};

export type ScreenSetting = {
  screenKey: ScreenKey;
  sortOrder: number;
  durationSeconds: number;
  enabled: boolean;
};

export type ScheduleTimesListMode = "all" | "prayers_only";

export type DisplayConfig = {
  synagogueName: string;
  minyanId: string | null;
  minyanName: string | null;
  /** מניין מבואה — מציג בין השאר תפילות מרוכזות */
  isHub: boolean;
  /** מניין פנימי בלי שם גלוי */
  isUnnamed: boolean;
  /** מיקום ומנהג לחישוב זמני היום וכניסת/יציאת שבת */
  location: SynagogueZmanimLocation;
  displayStyle: DisplayStyle;
  displayPalette: DisplayPalette;
  displayFont: DisplayFont;
  haftarahMinhag: HaftarahMinhag;
  /** לוח זמנים במסך הראשי: כל הזמנים או רק תפילות */
  scheduleTimesListMode: ScheduleTimesListMode;
  /** מסך ראשי: להציג תפילות ברשימה */
  scheduleShowPrayers: boolean;
  /** מסך ראשי: להציג שיעורים ברשימה */
  scheduleShowLessons: boolean;
  /** אילו זמנים הלכתיים להציג בלוח המסך הראשי (מפתחות Hebcal, בסדר הקטלוג) */
  scheduleZmanimKeys: string[];
  /** זמני היום למסך «לוח זמנים מלא». null = כמו במסך הראשי */
  fullScheduleZmanimKeys: string[] | null;
  /** מסך «לוח זמנים מלא» מציג גם תפילות. false = רק זמני היום */
  fullScheduleShowPrayers: boolean;
  /** מסך «לוח זמנים מלא» מציג גם שיעורים */
  fullScheduleShowLessons: boolean;
  /** מסך «שיעורים» בלבד: האם להציג מחיר */
  lessonsShowPrice: boolean;
  /** אילו ספרי לימוד יומי להציג במסך הלימוד היומי */
  dailyLearningKeys: string[];
  /** הודעת גבאי בת שורה אחת המוצגת בתחתית כל המסכים, בכל הסגנונות */
  footerText: string | null;
  screens: ScreenSetting[];
  prayerSettings: PrayerSetting[];
  parashaCatalog: ParashaPrayerCatalogRow[];
};

const DEFAULT_CONFIG: DisplayConfig = {
  synagogueName: "בית כנסת",
  minyanId: null,
  minyanName: null,
  isHub: false,
  isUnnamed: false,
  location: DEFAULT_ZMANIM_LOCATION,
  displayStyle: "classic",
  displayPalette: "inkIvory",
  displayFont: "heebo",
  haftarahMinhag: "ashkenazi",
  scheduleTimesListMode: "all",
  scheduleShowPrayers: true,
  scheduleShowLessons: false,
  scheduleZmanimKeys: DEFAULT_SCHEDULE_ZMANIM_KEYS,
  fullScheduleZmanimKeys: null,
  fullScheduleShowPrayers: true,
  fullScheduleShowLessons: true,
  lessonsShowPrice: false,
  dailyLearningKeys: DEFAULT_DAILY_LEARNING_KEYS,
  footerText: null,
  screens: [{ screenKey: "main", sortOrder: 1, durationSeconds: 25, enabled: true }],
  prayerSettings: [],
  parashaCatalog: []
};

function normalizeScheduleTimesListMode(raw: string | null | undefined): ScheduleTimesListMode {
  return raw === "prayers_only" ? "prayers_only" : "all";
}

/**
 * בחירת מניין לתצוגה:
 * - UUID — כמו קודם (`minyanim.id`)
 * - מספר בלבד (1, 2, …) — סדר לפי `created_at` עולה (כמו ברשימת הגבאי)
 * - כל מחרוזת אחרת — התאמת שם מדויקת (אחרי trim)
 */
export async function getDisplayConfig(synagogueId?: string | null, minyanSelector?: string | null): Promise<DisplayConfig> {
  const supabase = getSupabaseAdminClient() ?? getSupabaseServerClient();
  if (!supabase || !synagogueId) return DEFAULT_CONFIG;

  let synagogueRes = await supabase
    .from("synagogues")
    .select(
      "id, name, locality, latitude, longitude, elevation, timezone, candle_lighting_minutes, havdalah_mode, havdalah_minutes, lessons_show_price"
    )
    .eq("id", synagogueId)
    .maybeSingle();
  if (synagogueRes.error) {
    synagogueRes = await supabase
      .from("synagogues")
      .select(
        "id, name, locality, latitude, longitude, elevation, timezone, candle_lighting_minutes, havdalah_mode, havdalah_minutes"
      )
      .eq("id", synagogueId)
      .maybeSingle();
  }
  if (synagogueRes.error || !synagogueRes.data) return DEFAULT_CONFIG;

  const syn = synagogueRes.data as {
    name: string;
    locality: string | null;
    latitude: number | null;
    longitude: number | null;
    elevation: number | null;
    timezone: string | null;
    candle_lighting_minutes: number | null;
    havdalah_mode: string | null;
    havdalah_minutes: number | null;
    lessons_show_price?: boolean | null;
  };
  const lessonsShowPrice = syn.lessons_show_price === true;
  const location: SynagogueZmanimLocation = {
    locality: syn.locality ?? null,
    latitude: typeof syn.latitude === "number" ? syn.latitude : null,
    longitude: typeof syn.longitude === "number" ? syn.longitude : null,
    elevation: typeof syn.elevation === "number" ? syn.elevation : null,
    timezone: syn.timezone?.trim() || "Asia/Jerusalem",
    candleLightingMinutes:
      typeof syn.candle_lighting_minutes === "number" ? syn.candle_lighting_minutes : 40,
    havdalahMode: syn.havdalah_mode === "minutes" ? "minutes" : "tzeit",
    havdalahMinutes: typeof syn.havdalah_minutes === "number" ? syn.havdalah_minutes : 72
  };

  const token = minyanSelector?.trim() ?? "";

  let chosenMinyan: MinyanRow | null = null;

  async function selectMinyanim(fields: string) {
    return supabase!
      .from("minyanim")
      .select(fields)
      .eq("synagogue_id", synagogueId)
      .eq("is_active", true)
      .order("created_at", { ascending: true });
  }

  if (!token) {
    let r = await supabase
      .from("minyanim")
      .select(MINYAN_DISPLAY_FIELDS)
      .eq("synagogue_id", synagogueId)
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (r.error && /is_unnamed|is_hub/i.test(r.error.message)) {
      r = await supabase
        .from("minyanim")
        .select(MINYAN_DISPLAY_FIELDS_BASE)
        .eq("synagogue_id", synagogueId)
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
    }
    if (!r.error && r.data) chosenMinyan = r.data as MinyanRow;
  } else if (isUuid(token)) {
    let r = await supabase
      .from("minyanim")
      .select(MINYAN_DISPLAY_FIELDS)
      .eq("id", token)
      .eq("synagogue_id", synagogueId)
      .eq("is_active", true)
      .maybeSingle();
    if (r.error && /is_unnamed|is_hub/i.test(r.error.message)) {
      r = await supabase
        .from("minyanim")
        .select(MINYAN_DISPLAY_FIELDS_BASE)
        .eq("id", token)
        .eq("synagogue_id", synagogueId)
        .eq("is_active", true)
        .maybeSingle();
    }
    if (!r.error && r.data) chosenMinyan = r.data as MinyanRow;
  } else {
    let listRes = await selectMinyanim(MINYAN_DISPLAY_FIELDS);
    if (listRes.error && /is_unnamed|is_hub/i.test(listRes.error.message)) {
      listRes = await selectMinyanim(MINYAN_DISPLAY_FIELDS_BASE);
    }

    const rows = (listRes.data ?? []) as unknown as MinyanRow[];
    if (!listRes.error && rows.length) {
      if (isOrdinalToken(token)) {
        const n = Number.parseInt(token, 10);
        chosenMinyan =
          Number.isInteger(n) && n >= 1 && n <= rows.length ? (rows[n - 1] ?? null) : (rows[0] ?? null);
      } else {
        chosenMinyan = rows.find((r) => r.name.trim() === token) ?? null;
      }
    }
  }

  if (!chosenMinyan) {
    return {
      ...DEFAULT_CONFIG,
      synagogueName: syn.name,
      location,
      lessonsShowPrice
    };
  }
  const [screensRes, prayerRes, fullScheduleRes, fullSchedulePrayersRes, fullScheduleLessonsRes, mainScheduleRes] =
    await Promise.all([
      supabase
        .from("minyan_display_screens")
        .select("screen_key, sort_order, duration_seconds, enabled")
        .eq("minyan_id", chosenMinyan.id),
      supabase
        .from("minyan_prayers")
        .select(
          "category, prayer_type, days_of_week, mode, fixed_time, zman_anchor, offset_minutes, round_mode, sort_order, parasha_key, lock_to_sunday"
        )
        .eq("minyan_id", chosenMinyan.id),
      supabase.from("minyanim").select("full_schedule_zmanim_keys").eq("id", chosenMinyan.id).maybeSingle(),
      supabase.from("minyanim").select("full_schedule_show_prayers").eq("id", chosenMinyan.id).maybeSingle(),
      supabase.from("minyanim").select("full_schedule_show_lessons").eq("id", chosenMinyan.id).maybeSingle(),
      supabase
        .from("minyanim")
        .select("schedule_show_prayers, schedule_show_lessons")
        .eq("id", chosenMinyan.id)
        .maybeSingle()
    ]);
  const fullScheduleShowPrayers =
    Boolean(fullSchedulePrayersRes.error) ||
    (fullSchedulePrayersRes.data as { full_schedule_show_prayers?: boolean | null } | null)?.full_schedule_show_prayers !==
      false;
  const fullScheduleShowLessons =
    Boolean(fullScheduleLessonsRes.error) ||
    (fullScheduleLessonsRes.data as { full_schedule_show_lessons?: boolean | null } | null)?.full_schedule_show_lessons !==
      false;
  const mainScheduleRow = mainScheduleRes.error
    ? null
    : (mainScheduleRes.data as {
        schedule_show_prayers?: boolean | null;
        schedule_show_lessons?: boolean | null;
      } | null);
  const scheduleShowPrayers = mainScheduleRow ? mainScheduleRow.schedule_show_prayers !== false : true;
  const scheduleShowLessons = mainScheduleRow ? mainScheduleRow.schedule_show_lessons === true : false;
  const fullScheduleZmanimKeys = fullScheduleRes.error
    ? null
    : sanitizeScheduleZmanimKeys(
        (fullScheduleRes.data as { full_schedule_zmanim_keys?: string[] | null } | null)?.full_schedule_zmanim_keys
      );

  const screens: ScreenSetting[] =
    screensRes.error || !screensRes.data?.length
      ? DEFAULT_CONFIG.screens
      : screensRes.data
          .map((row) => ({
            screenKey: row.screen_key as ScreenKey,
            sortOrder: row.sort_order,
            durationSeconds: row.duration_seconds,
            enabled: row.enabled
          }))
          .sort((a, b) => a.sortOrder - b.sortOrder);

  const prayerSettings: PrayerSetting[] =
    prayerRes.error || !prayerRes.data?.length
      ? []
      : prayerRes.data
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map((row) => ({
            category: row.category as "weekday" | "shabbat",
            prayerType: row.prayer_type as PrayerType,
            daysOfWeek: Array.isArray(row.days_of_week) ? row.days_of_week.map((d) => Number(d)) : [],
            mode: row.mode as "fixed" | "relative" | "parasha",
            fixedTime: row.fixed_time,
            zmanAnchor: row.zman_anchor,
            offsetMinutes: row.offset_minutes,
            roundMode: (row.round_mode as "none" | "up" | "down") ?? "none",
            parashaKey: typeof row.parasha_key === "string" && row.parasha_key.trim() ? row.parasha_key.trim() : null,
            lockToSunday: Boolean(row.lock_to_sunday)
          }));

  const footerText =
    typeof chosenMinyan.display_footer_text === "string" && chosenMinyan.display_footer_text.trim()
      ? chosenMinyan.display_footer_text.trim()
      : null;

  const parashaCatalog = await getParashaPrayerCatalog(chosenMinyan.id);

  const isUnnamed = Boolean(chosenMinyan.is_unnamed) || !String(chosenMinyan.name ?? "").trim();
  const isHub = Boolean(chosenMinyan.is_hub);

  return {
    synagogueName: syn.name,
    minyanId: chosenMinyan.id,
    minyanName: isUnnamed ? syn.name : chosenMinyan.name,
    isHub,
    isUnnamed,
    location,
    displayStyle: normalizeDisplayStyle(chosenMinyan.display_style),
    displayPalette: resolveDisplayPalette(
      normalizeDisplayStyle(chosenMinyan.display_style),
      chosenMinyan.display_palette
    ),
    displayFont: resolveDisplayFont(chosenMinyan.display_font),
    haftarahMinhag: resolveHaftarahMinhag(chosenMinyan.haftarah_minhag),
    scheduleTimesListMode: normalizeScheduleTimesListMode(chosenMinyan.schedule_times_list),
    scheduleShowPrayers,
    scheduleShowLessons,
    scheduleZmanimKeys: sanitizeScheduleZmanimKeys(chosenMinyan.schedule_zmanim_keys) ?? DEFAULT_SCHEDULE_ZMANIM_KEYS,
    fullScheduleZmanimKeys,
    fullScheduleShowPrayers,
    fullScheduleShowLessons,
    lessonsShowPrice,
    dailyLearningKeys: resolveDailyLearningKeys(chosenMinyan.daily_learning_keys),
    footerText,
    screens,
    prayerSettings,
    parashaCatalog
  };
}

