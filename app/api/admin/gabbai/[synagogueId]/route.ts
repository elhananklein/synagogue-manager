import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAllBulletinItemsForAdmin, saveBulletinItems, type BulletinItemInput } from "@/lib/bulletin-board";
import { getShabbatAgendaItemsByMinyanIds, saveShabbatAgendaItems, type ShabbatAgendaItemInput } from "@/lib/shabbat-agenda";
import { getDisplaySnapshot, toIsoDateJerusalem } from "@/lib/hebcal";
import { applyOccasionDisplayLabel, resolveOccasionCluster, weeklyOccasionIso } from "@/lib/sacred-occasion";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { sanitizeScheduleZmanimKeys } from "@/lib/zmanim-catalog";
import { sanitizeDailyLearningKeys } from "@/lib/daily-learning-catalog";
import { canManageSynagogue, getAdminContext } from "@/lib/auth";
import { sortPrayersForSave } from "@/lib/prayer-order";
import { getParashaPrayerCatalogByMinyanIds } from "@/lib/parasha-prayer-catalog-db";
import { normalizeClockTime } from "@/lib/parasha-prayer-catalog";
import { getLessonWorkspace, saveLessonWorkspace, type LessonInput, type LessonSeriesInput } from "@/lib/lessons";
import {
  isDisplayStyle,
  resolveDisplayPalette,
  type DisplayPalette,
  type DisplayStyle
} from "@/lib/display-theme";
import { resolveDisplayFont, type DisplayFont } from "@/lib/display-font";
import { resolveHaftarahMinhag } from "@/lib/haftarah-minhag";
import { resolveHalachaSourceKey, type HalachaSourceKey } from "@/lib/halacha-source";
import {
  DEFAULT_ALIYAH_MESSAGE_TEMPLATE,
  normalizeDonationUrl,
  validateAliyahMessageTemplate
} from "@/lib/aliyah-message";
import { createOrRevealMinyan, ensureDefaultMinyan } from "@/lib/minyan-ensure";

/** בודק שלמשתמש המחובר יש הרשאה לנהל את בית הכנסת. מחזיר NextResponse בדחייה. */
async function requireSynagogueAccess(synagogueId: string): Promise<NextResponse | null> {
  const ctx = await getAdminContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (!canManageSynagogue(ctx, synagogueId))
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  return null;
}

type PrayerSettingInput = {
  category: "weekday" | "shabbat";
  prayerType: "סליחות" | "שחרית" | "מנחה" | "ערבית" | "מנחה ערב שבת" | "שחרית שבת" | "מנחה שבת" | "ערבית מוצ'ש";
  daysOfWeek: number[];
  mode: "fixed" | "relative" | "parasha";
  fixedTime: string | null;
  zmanAnchor: string | null;
  offsetMinutes: number | null;
  roundMode: "none" | "up" | "down";
  parashaKey?: string | null;
  lockToSunday?: boolean;
};

type ScreenInput = {
  screenKey:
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
  sortOrder: number;
  durationSeconds: number;
  enabled: boolean;
};

type MinyanInput = {
  id?: string;
  name: string;
  displayStyle: DisplayStyle;
  displayPalette?: DisplayPalette | string | null;
  displayFont?: DisplayFont | string | null;
  haftarahMinhag?: string | null;
  /** לוח במסך הראשי: כל הזמנים או רק תפילות */
  scheduleTimesListMode: "all" | "prayers_only";
  /** אילו זמנים הלכתיים להציג בלוח המסך הראשי (מפתחות Hebcal) */
  scheduleZmanimKeys?: string[] | null;
  dailyLearningKeys?: string[] | null;
  /** טקסט חופשי לכותרת תחתונה בתצוגה */
  footerText?: string | null;
  prayerSettings: PrayerSettingInput[];
  screens: ScreenInput[];
  shabbatAgendaItems?: ShabbatAgendaItemInput[];
};

type HalachaSettingsInput = {
  startDate: string;
  sourceKey: HalachaSourceKey;
  displayMode: "summary" | "full";
};

export const dynamic = "force-dynamic";

export async function GET(_: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId } = await context.params;
  const denied = await requireSynagogueAccess(synagogueId);
  if (denied) return denied;

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "missing_service_role_key" }, { status: 500 });
  }

  let synagogueRes = await supabase
    .from("synagogues")
    .select("id, name, logo_url, logo_updated_at, donation_url, aliyah_message_template, lessons_show_price")
    .eq("id", synagogueId)
    .maybeSingle();
  let messagingReady = !synagogueRes.error;
  let lessonsShowPriceReady = !synagogueRes.error;
  if (synagogueRes.error) {
    synagogueRes = await supabase
      .from("synagogues")
      .select("id, name, logo_url, logo_updated_at, donation_url, aliyah_message_template")
      .eq("id", synagogueId)
      .maybeSingle();
    messagingReady = !synagogueRes.error;
    lessonsShowPriceReady = false;
  }
  if (synagogueRes.error) {
    synagogueRes = await supabase
      .from("synagogues")
      .select("id, name, logo_url, logo_updated_at")
      .eq("id", synagogueId)
      .maybeSingle();
    messagingReady = false;
    lessonsShowPriceReady = false;
  }
  if (synagogueRes.error) {
    synagogueRes = await supabase.from("synagogues").select("id, name").eq("id", synagogueId).maybeSingle();
    messagingReady = false;
    lessonsShowPriceReady = false;
  }
  if (synagogueRes.error || !synagogueRes.data) {
    return NextResponse.json({ ok: false, error: "synagogue_not_found" }, { status: 404 });
  }
  const synagogueRow = synagogueRes.data as {
    id: string;
    name: string;
    logo_url?: string | null;
    logo_updated_at?: string | null;
    donation_url?: string | null;
    aliyah_message_template?: string | null;
    lessons_show_price?: boolean | null;
  };
  const messagingRow = messagingReady
    ? {
        donation_url: synagogueRow.donation_url ?? null,
        aliyah_message_template: synagogueRow.aliyah_message_template ?? null
      }
    : null;
  const lessonsShowPrice = lessonsShowPriceReady && synagogueRow.lessons_show_price === true;

  await ensureDefaultMinyan(synagogueId);

  const MINYAN_BASE_FIELDS =
    "id, name, display_style, display_palette, display_font, haftarah_minhag, is_active, schedule_times_list, schedule_zmanim_keys, daily_learning_keys, display_footer_text, is_unnamed, is_hub";
  const MINYAN_BASE_FIELDS_LEGACY =
    "id, name, display_style, display_palette, display_font, haftarah_minhag, is_active, schedule_times_list, schedule_zmanim_keys, daily_learning_keys, display_footer_text";
  const MINYAN_FAT_FIELDS = `${MINYAN_BASE_FIELDS}, donation_url, full_schedule_zmanim_keys, full_schedule_show_prayers, full_schedule_show_lessons, schedule_show_prayers, schedule_show_lessons`;
  const MINYAN_FAT_FIELDS_LEGACY = `${MINYAN_BASE_FIELDS_LEGACY}, donation_url, full_schedule_zmanim_keys, full_schedule_show_prayers, full_schedule_show_lessons, schedule_show_prayers, schedule_show_lessons`;

  let minyanRows: Array<Record<string, unknown>> = [];
  let minyanResError: string | null = null;
  let minyanFatOk = false;
  {
    const fat = await supabase
      .from("minyanim")
      .select(MINYAN_FAT_FIELDS)
      .eq("synagogue_id", synagogueId)
      .order("created_at", { ascending: true });
    if (!fat.error) {
      minyanFatOk = true;
      minyanRows = (fat.data ?? []) as Array<Record<string, unknown>>;
    } else if (fat.error && /is_unnamed|is_hub/i.test(fat.error.message)) {
      const fatLegacy = await supabase
        .from("minyanim")
        .select(MINYAN_FAT_FIELDS_LEGACY)
        .eq("synagogue_id", synagogueId)
        .order("created_at", { ascending: true });
      if (!fatLegacy.error) {
        minyanFatOk = true;
        minyanRows = (fatLegacy.data ?? []) as Array<Record<string, unknown>>;
      } else {
        const thin = await supabase
          .from("minyanim")
          .select(MINYAN_BASE_FIELDS_LEGACY)
          .eq("synagogue_id", synagogueId)
          .order("created_at", { ascending: true });
        minyanResError = thin.error?.message ?? null;
        minyanRows = (thin.data ?? []) as Array<Record<string, unknown>>;
      }
    } else {
      const thin = await supabase
        .from("minyanim")
        .select(MINYAN_BASE_FIELDS)
        .eq("synagogue_id", synagogueId)
        .order("created_at", { ascending: true });
      if (thin.error && /is_unnamed|is_hub/i.test(thin.error.message)) {
        const thinLegacy = await supabase
          .from("minyanim")
          .select(MINYAN_BASE_FIELDS_LEGACY)
          .eq("synagogue_id", synagogueId)
          .order("created_at", { ascending: true });
        minyanResError = thinLegacy.error?.message ?? null;
        minyanRows = (thinLegacy.data ?? []) as Array<Record<string, unknown>>;
      } else {
        minyanResError = thin.error?.message ?? null;
        minyanRows = (thin.data ?? []) as Array<Record<string, unknown>>;
      }
    }
  }
  let minyanDonationReady = minyanFatOk;
  let fullScheduleReady = minyanFatOk;
  let fullSchedulePrayersReady = minyanFatOk;
  let fullScheduleLessonsReady = minyanFatOk;
  let mainScheduleContentReady = minyanFatOk;
  const minyanIds = minyanRows.map((m) => String(m.id));

  const [
    prayerRes,
    screensRes,
    // probe עמודות מניין חסרות רק אם ה־select המורחב נכשל
    minyanDonationRes,
    fullScheduleRes,
    fullSchedulePrayersRes,
    fullScheduleLessonsRes,
    mainScheduleContentRes,
    halachaSettingsRes,
    lessonsWorkspace,
    bulletinItems,
    agendaByMinyan,
    catalogByMinyan,
    occasionBundle
  ] = await Promise.all([
    minyanIds.length
      ? supabase
          .from("minyan_prayers")
          .select(
            "id, minyan_id, category, prayer_type, days_of_week, mode, fixed_time, zman_anchor, offset_minutes, round_mode, sort_order, parasha_key, lock_to_sunday"
          )
          .in("minyan_id", minyanIds)
      : Promise.resolve({ data: [], error: null }),
    minyanIds.length
      ? supabase
          .from("minyan_display_screens")
          .select("id, minyan_id, screen_key, sort_order, duration_seconds, enabled")
          .in("minyan_id", minyanIds)
      : Promise.resolve({ data: [], error: null }),
    !minyanDonationReady && minyanIds.length
      ? supabase.from("minyanim").select("id, donation_url").in("id", minyanIds)
      : Promise.resolve({ data: null, error: null }),
    !fullScheduleReady && minyanIds.length
      ? supabase.from("minyanim").select("id, full_schedule_zmanim_keys").in("id", minyanIds)
      : Promise.resolve({ data: null, error: null }),
    !fullSchedulePrayersReady && minyanIds.length
      ? supabase.from("minyanim").select("id, full_schedule_show_prayers").in("id", minyanIds)
      : Promise.resolve({ data: null, error: null }),
    !fullScheduleLessonsReady && minyanIds.length
      ? supabase.from("minyanim").select("id, full_schedule_show_lessons").in("id", minyanIds)
      : Promise.resolve({ data: null, error: null }),
    !mainScheduleContentReady && minyanIds.length
      ? supabase.from("minyanim").select("id, schedule_show_prayers, schedule_show_lessons").in("id", minyanIds)
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("synagogue_halacha_settings")
      .select("start_date, source_key, display_mode")
      .eq("synagogue_id", synagogueId)
      .maybeSingle(),
    getLessonWorkspace(synagogueId),
    getAllBulletinItemsForAdmin(synagogueId),
    getShabbatAgendaItemsByMinyanIds(minyanIds),
    getParashaPrayerCatalogByMinyanIds(minyanIds),
    (async () => {
      try {
        const todayIso = toIsoDateJerusalem();
        const snap = await getDisplaySnapshot(todayIso, { omitDailyLearning: true });
        const currentParasha =
          applyOccasionDisplayLabel(snap.parasha, weeklyOccasionIso(todayIso)) ||
          (snap.parasha && snap.parasha !== "לא נמצא" ? snap.parasha : null);
        return { currentParasha, occasionDays: resolveOccasionCluster(todayIso).days };
      } catch {
        return {
          currentParasha: null as string | null,
          occasionDays: [] as ReturnType<typeof resolveOccasionCluster>["days"]
        };
      }
    })()
  ]);

  if (minyanDonationRes.data) {
    minyanDonationReady = !minyanDonationRes.error;
  }
  if (fullScheduleRes.data) fullScheduleReady = !fullScheduleRes.error;
  if (fullSchedulePrayersRes.data) fullSchedulePrayersReady = !fullSchedulePrayersRes.error;
  if (fullScheduleLessonsRes.data) fullScheduleLessonsReady = !fullScheduleLessonsRes.error;
  if (mainScheduleContentRes.data) mainScheduleContentReady = !mainScheduleContentRes.error;

  const minyanDonationUrls = new Map(
    (
      (minyanDonationRes.data as Array<{ id: string; donation_url: string | null }> | null) ??
      (minyanRows as Array<{ id: string; donation_url?: string | null }>)
    ).map((row) => [String(row.id), typeof row.donation_url === "string" ? row.donation_url : ""])
  );
  const fullScheduleKeys = new Map(
    (
      (fullScheduleRes.data as Array<{ id: string; full_schedule_zmanim_keys: string[] | null }> | null) ??
      (minyanRows as Array<{ id: string; full_schedule_zmanim_keys?: string[] | null }>)
    ).map((row) => [String(row.id), sanitizeScheduleZmanimKeys(row.full_schedule_zmanim_keys)])
  );
  const fullSchedulePrayers = new Map(
    (
      (fullSchedulePrayersRes.data as Array<{ id: string; full_schedule_show_prayers: boolean | null }> | null) ??
      (minyanRows as Array<{ id: string; full_schedule_show_prayers?: boolean | null }>)
    ).map((row) => [String(row.id), row.full_schedule_show_prayers !== false])
  );
  const fullScheduleLessons = new Map(
    (
      (fullScheduleLessonsRes.data as Array<{ id: string; full_schedule_show_lessons: boolean | null }> | null) ??
      (minyanRows as Array<{ id: string; full_schedule_show_lessons?: boolean | null }>)
    ).map((row) => [String(row.id), row.full_schedule_show_lessons !== false])
  );
  const mainScheduleShowPrayers = new Map(
    (
      (mainScheduleContentRes.data as Array<{
        id: string;
        schedule_show_prayers: boolean | null;
        schedule_show_lessons?: boolean | null;
      }> | null) ?? (minyanRows as Array<{ id: string; schedule_show_prayers?: boolean | null }>)
    ).map((row) => [String(row.id), row.schedule_show_prayers !== false])
  );
  const mainScheduleShowLessons = new Map(
    (
      (mainScheduleContentRes.data as Array<{
        id: string;
        schedule_show_lessons: boolean | null;
      }> | null) ?? (minyanRows as Array<{ id: string; schedule_show_lessons?: boolean | null }>)
    ).map((row) => [String(row.id), row.schedule_show_lessons === true])
  );

  if (minyanResError || prayerRes.error || screensRes.error || halachaSettingsRes.error) {
    return NextResponse.json({ ok: false, error: "failed_loading_settings" }, { status: 500 });
  }

  const mappedMinyanim = minyanRows.map((minyan) => ({
    id: minyan.id as string,
    name: String(minyan.name ?? ""),
    isUnnamed: Boolean(minyan.is_unnamed) || !String(minyan.name ?? "").trim(),
    isHub: Boolean(minyan.is_hub),
    donationUrl: minyanDonationUrls.get(String(minyan.id)) ?? "",
    displayStyle: (isDisplayStyle(String(minyan.display_style ?? ""))
      ? (minyan.display_style as DisplayStyle)
      : "classic") as DisplayStyle,
    displayPalette: resolveDisplayPalette(
      isDisplayStyle(String(minyan.display_style ?? "")) ? (minyan.display_style as DisplayStyle) : "classic",
      typeof minyan.display_palette === "string" ? minyan.display_palette : null
    ),
    displayFont: resolveDisplayFont(typeof minyan.display_font === "string" ? minyan.display_font : null),
    isActive: Boolean(minyan.is_active),
    scheduleTimesListMode: minyan.schedule_times_list === "prayers_only" ? "prayers_only" : "all",
    scheduleZmanimKeys: sanitizeScheduleZmanimKeys(
      minyan.schedule_zmanim_keys as string[] | null | undefined
    ),
    scheduleShowPrayers: mainScheduleShowPrayers.get(String(minyan.id)) ?? true,
    scheduleShowLessons: mainScheduleShowLessons.get(String(minyan.id)) ?? false,
    fullScheduleZmanimKeys: fullScheduleKeys.get(String(minyan.id)) ?? null,
    fullScheduleShowPrayers: fullSchedulePrayers.get(String(minyan.id)) ?? true,
    fullScheduleShowLessons: fullScheduleLessons.get(String(minyan.id)) ?? true,
    dailyLearningKeys: sanitizeDailyLearningKeys(
      minyan.daily_learning_keys as string[] | null | undefined
    ),
    footerText: typeof minyan.display_footer_text === "string" ? minyan.display_footer_text : null,
    haftarahMinhag: resolveHaftarahMinhag(
      typeof minyan.haftarah_minhag === "string" ? minyan.haftarah_minhag : null
    ),
    prayerSettings: (prayerRes.data ?? [])
      .filter((p) => p.minyan_id === minyan.id)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((p) => ({
        category: p.category,
        prayerType: p.prayer_type,
        daysOfWeek: Array.isArray(p.days_of_week) ? p.days_of_week.map((d) => Number(d)) : [],
        mode: p.mode,
        fixedTime: normalizeClockTime(p.fixed_time),
        zmanAnchor: p.zman_anchor,
        offsetMinutes: p.offset_minutes,
        roundMode: p.round_mode ?? "none",
        parashaKey: typeof p.parasha_key === "string" && p.parasha_key.trim() ? p.parasha_key.trim() : null,
        lockToSunday: Boolean(p.lock_to_sunday)
      })),
    screens: (screensRes.data ?? [])
      .filter((s) => s.minyan_id === minyan.id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((s) => ({
        screenKey: s.screen_key,
        sortOrder: s.sort_order,
        durationSeconds: s.duration_seconds,
        enabled: s.enabled
      }))
  }));
  const halachaSettings = {
    startDate: halachaSettingsRes.data?.start_date ?? new Date().toISOString().slice(0, 10),
    sourceKey: resolveHalachaSourceKey(halachaSettingsRes.data?.source_key),
    displayMode: (halachaSettingsRes.data?.display_mode as "summary" | "full") ?? "summary"
  };
  const minyanimWithAgenda = mappedMinyanim.map((minyan) => ({
    ...minyan,
    shabbatAgendaItems: minyan.id ? (agendaByMinyan[minyan.id] ?? []) : [],
    parashaCatalog: minyan.id ? (catalogByMinyan[minyan.id] ?? []) : []
  }));
  const { currentParasha, occasionDays } = occasionBundle;

  return NextResponse.json({
    ok: true,
    data: {
      synagogue: {
        id: synagogueRow.id,
        name: synagogueRow.name,
        logoUrl: typeof synagogueRow.logo_url === "string" && synagogueRow.logo_url.trim() ? synagogueRow.logo_url.trim() : null,
        logoUpdatedAt: typeof synagogueRow.logo_updated_at === "string" ? synagogueRow.logo_updated_at : null,
        donationUrl: messagingRow?.donation_url ?? "",
        aliyahMessageTemplate: messagingRow?.aliyah_message_template ?? "",
        messagingReady,
        minyanDonationReady,
        fullScheduleReady,
        fullSchedulePrayersReady,
        fullScheduleLessonsReady,
        mainScheduleContentReady,
        lessonsShowPriceReady,
        lessonsShowPrice
      },
      minyanim: minyanimWithAgenda,
      halachaSettings,
      bulletinItems,
      lessons: { ...lessonsWorkspace, showPrice: lessonsShowPrice },
      currentParasha,
      occasionDays
    }
  });
}

export async function POST(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId } = await context.params;
  const denied = await requireSynagogueAccess(synagogueId);
  if (denied) return denied;

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "missing_service_role_key" }, { status: 500 });
  }
  const db = supabase;

  const payload = (await request.json()) as {
    section?: string;
    synagogueName?: string;
    donationUrl?: string | null;
    aliyahMessageTemplate?: string | null;
    minyanim?: MinyanInput[];
    minyanId?: string;
    minyanName?: string;
    minyanNames?: Array<{
      id: string;
      name: string;
      haftarahMinhag?: string | null;
      donationUrl?: string | null;
      isHub?: boolean;
    }>;
    prayerSettings?: PrayerSettingInput[];
    screens?: ScreenInput[];
    displayStyle?: DisplayStyle;
    displayPalette?: DisplayPalette | string | null;
    displayFont?: DisplayFont | string | null;
    haftarahMinhag?: string | null;
    scheduleTimesListMode?: "all" | "prayers_only";
    scheduleZmanimKeys?: string[] | null;
    fullScheduleZmanimKeys?: string[] | null;
    fullScheduleShowPrayers?: boolean;
    fullScheduleShowLessons?: boolean;
    scheduleShowPrayers?: boolean;
    scheduleShowLessons?: boolean;
    dailyLearningKeys?: string[] | null;
    footerText?: string | null;
    shabbatAgendaItems?: ShabbatAgendaItemInput[];
    halachaSettings?: HalachaSettingsInput;
    bulletinItems?: BulletinItemInput[];
    series?: LessonSeriesInput[];
    lessons?: LessonInput[];
    lessonsShowPrice?: boolean;
  };

  const section = payload.section ?? "full";

  async function ownedMinyanId(minyanId: string | undefined): Promise<string | null> {
    if (!minyanId) return null;
    const res = await db
      .from("minyanim")
      .select("id")
      .eq("id", minyanId)
      .eq("synagogue_id", synagogueId)
      .maybeSingle();
    return res.data?.id ? String(res.data.id) : null;
  }

  if (section === "bulletin") {
    if (!payload.bulletinItems) {
      return NextResponse.json({ ok: false, error: "missing_bulletin" }, { status: 400 });
    }
    const bulletinResult = await saveBulletinItems(synagogueId, payload.bulletinItems);
    if (!bulletinResult.ok) {
      return NextResponse.json({ ok: false, error: bulletinResult.error }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (section === "lessons") {
    const lessonsResult = await saveLessonWorkspace(synagogueId, {
      series: payload.series ?? [],
      lessons: payload.lessons ?? []
    });
    if (!lessonsResult.ok) {
      const status =
        lessonsResult.error.startsWith("lesson_") || lessonsResult.error.startsWith("lesson_series_")
          ? 400
          : 500;
      return NextResponse.json({ ok: false, error: lessonsResult.error }, { status });
    }
    if (payload.lessonsShowPrice !== undefined) {
      const priceUpdate = await db
        .from("synagogues")
        .update({ lessons_show_price: payload.lessonsShowPrice === true })
        .eq("id", synagogueId);
      if (priceUpdate.error) {
        const missing = /lessons_show_price/i.test(priceUpdate.error.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_lessons_show_price_column" : priceUpdate.error.message },
          { status: missing ? 400 : 500 }
        );
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (section === "shabbat") {
    const minyanId = await ownedMinyanId(payload.minyanId);
    if (!minyanId) return NextResponse.json({ ok: false, error: "missing_minyan" }, { status: 400 });
    const agendaResult = await saveShabbatAgendaItems(minyanId, payload.shabbatAgendaItems ?? []);
    if (!agendaResult.ok) {
      return NextResponse.json({ ok: false, error: agendaResult.error }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (section === "prayers") {
    const minyanId = await ownedMinyanId(payload.minyanId);
    if (!minyanId) return NextResponse.json({ ok: false, error: "missing_minyan" }, { status: 400 });
    const prayerSettings = payload.prayerSettings ?? [];
    for (const p of prayerSettings) {
      if (p.mode === "parasha") {
        if (p.category !== "weekday") {
          return NextResponse.json({ ok: false, error: "parasha_mode_weekday_only" }, { status: 400 });
        }
        const usesCatalog =
          !p.parashaKey?.trim() && (p.prayerType === "מנחה" || p.prayerType === "ערבית");
        if (!usesCatalog && (!p.parashaKey?.trim() || !p.fixedTime?.trim())) {
          return NextResponse.json({ ok: false, error: "parasha_requires_key_and_time" }, { status: 400 });
        }
      }
    }
    const { error: deletePrayerError } = await supabase.from("minyan_prayers").delete().eq("minyan_id", minyanId);
    if (deletePrayerError) return NextResponse.json({ ok: false, error: deletePrayerError.message }, { status: 500 });
    if (prayerSettings.length) {
      const orderedPrayers = sortPrayersForSave(prayerSettings);
      const { error: insertPrayerError } = await supabase.from("minyan_prayers").insert(
        orderedPrayers.map((p, index) => ({
          minyan_id: minyanId,
          category: p.category,
          prayer_type: p.prayerType,
          days_of_week: p.category === "weekday" ? (p.daysOfWeek ?? []) : [],
          mode: p.mode,
          fixed_time:
            p.mode === "fixed" || p.mode === "parasha" ? normalizeClockTime(p.fixedTime) : null,
          zman_anchor: p.mode === "relative" ? p.zmanAnchor : null,
          offset_minutes: p.mode === "relative" ? p.offsetMinutes : null,
          round_mode: p.mode === "relative" ? (p.roundMode ?? "none") : "none",
          parasha_key: p.mode === "parasha" ? p.parashaKey?.trim() ?? null : null,
          lock_to_sunday:
            p.mode === "relative" &&
            p.category === "weekday" &&
            (p.prayerType === "מנחה" || p.prayerType === "ערבית") &&
            Boolean(p.lockToSunday),
          sort_order: index + 1
        }))
      );
      if (insertPrayerError) return NextResponse.json({ ok: false, error: insertPrayerError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (section === "look") {
    const minyanId = await ownedMinyanId(payload.minyanId);
    if (!minyanId) return NextResponse.json({ ok: false, error: "missing_minyan" }, { status: 400 });
    const displayStyle = isDisplayStyle(payload.displayStyle) ? payload.displayStyle : "classic";
    const { error } = await supabase
      .from("minyanim")
      .update({
        display_style: displayStyle,
        display_palette: resolveDisplayPalette(displayStyle, payload.displayPalette),
        display_font: resolveDisplayFont(payload.displayFont),
        schedule_times_list: payload.scheduleTimesListMode === "prayers_only" ? "prayers_only" : "all",
        schedule_zmanim_keys: sanitizeScheduleZmanimKeys(payload.scheduleZmanimKeys),
        daily_learning_keys: sanitizeDailyLearningKeys(payload.dailyLearningKeys),
        display_footer_text: payload.footerText?.trim() ? payload.footerText.trim() : null
      })
      .eq("id", minyanId)
      .eq("synagogue_id", synagogueId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    if (payload.fullScheduleZmanimKeys !== undefined) {
      const { error: fullScheduleError } = await supabase
        .from("minyanim")
        .update({ full_schedule_zmanim_keys: sanitizeScheduleZmanimKeys(payload.fullScheduleZmanimKeys) })
        .eq("id", minyanId)
        .eq("synagogue_id", synagogueId);
      if (fullScheduleError) {
        const missing = /full_schedule_zmanim_keys/i.test(fullScheduleError.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_full_schedule_column" : fullScheduleError.message },
          { status: 500 }
        );
      }
    }
    if (payload.fullScheduleShowPrayers !== undefined) {
      const { error: fullPrayersError } = await supabase
        .from("minyanim")
        .update({ full_schedule_show_prayers: payload.fullScheduleShowPrayers !== false })
        .eq("id", minyanId)
        .eq("synagogue_id", synagogueId);
      if (fullPrayersError) {
        const missing = /full_schedule_show_prayers/i.test(fullPrayersError.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_full_schedule_prayers_column" : fullPrayersError.message },
          { status: 500 }
        );
      }
    }
    if (payload.fullScheduleShowLessons !== undefined) {
      const { error: fullLessonsError } = await supabase
        .from("minyanim")
        .update({ full_schedule_show_lessons: payload.fullScheduleShowLessons !== false })
        .eq("id", minyanId)
        .eq("synagogue_id", synagogueId);
      if (fullLessonsError) {
        const missing = /full_schedule_show_lessons/i.test(fullLessonsError.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_full_schedule_lessons_column" : fullLessonsError.message },
          { status: 500 }
        );
      }
    }
    if (payload.scheduleShowPrayers !== undefined || payload.scheduleShowLessons !== undefined) {
      const { error: mainContentError } = await supabase
        .from("minyanim")
        .update({
          ...(payload.scheduleShowPrayers !== undefined
            ? { schedule_show_prayers: payload.scheduleShowPrayers !== false }
            : {}),
          ...(payload.scheduleShowLessons !== undefined
            ? { schedule_show_lessons: payload.scheduleShowLessons === true }
            : {})
        })
        .eq("id", minyanId)
        .eq("synagogue_id", synagogueId);
      if (mainContentError) {
        const missing = /schedule_show_prayers|schedule_show_lessons/i.test(mainContentError.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_main_schedule_content_columns" : mainContentError.message },
          { status: missing ? 400 : 500 }
        );
      }
    }
    const { error: deleteScreenError } = await supabase.from("minyan_display_screens").delete().eq("minyan_id", minyanId);
    if (deleteScreenError) return NextResponse.json({ ok: false, error: deleteScreenError.message }, { status: 500 });
    const screens = [...(payload.screens ?? [])];
    if (!screens.some((s) => s.screenKey === "memorial")) {
      screens.push({
        screenKey: "memorial",
        sortOrder: screens.length + 1,
        durationSeconds: 20,
        enabled: true
      });
    } else {
      for (const s of screens) {
        if (s.screenKey === "memorial") s.enabled = true;
      }
    }
    if (screens.length) {
      const { error: insertScreenError } = await supabase.from("minyan_display_screens").insert(
        screens.map((s) => ({
          minyan_id: minyanId,
          screen_key: s.screenKey,
          sort_order: s.sortOrder,
          duration_seconds: s.durationSeconds,
          enabled: s.screenKey === "memorial" ? true : s.enabled
        }))
      );
      if (insertScreenError) return NextResponse.json({ ok: false, error: insertScreenError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (section === "settings") {
    const synagogueName = payload.synagogueName?.trim();
    if (!synagogueName) {
      return NextResponse.json({ ok: false, error: "missing_synagogue_name" }, { status: 400 });
    }
    const updatesMessaging = payload.donationUrl !== undefined || payload.aliyahMessageTemplate !== undefined;
    const donationUrl = normalizeDonationUrl(payload.donationUrl);
    const template = String(payload.aliyahMessageTemplate ?? "").trim();
    if (updatesMessaging) {
      if (donationUrl == null) {
        return NextResponse.json({ ok: false, error: "invalid_donation_url" }, { status: 400 });
      }
      const templateError = validateAliyahMessageTemplate(template);
      if (templateError) return NextResponse.json({ ok: false, error: templateError }, { status: 400 });
    }
    const minyanDonationUrls = new Map<string, string>();
    for (const row of payload.minyanNames ?? []) {
      if (!row.id || row.donationUrl === undefined) continue;
      const normalized = normalizeDonationUrl(row.donationUrl);
      if (normalized == null) {
        return NextResponse.json({ ok: false, error: "invalid_minyan_donation_url" }, { status: 400 });
      }
      minyanDonationUrls.set(row.id, normalized);
    }
    const { error: synagogueUpdateError } = await supabase
      .from("synagogues")
      .update({ name: synagogueName })
      .eq("id", synagogueId);
    if (synagogueUpdateError) {
      return NextResponse.json({ ok: false, error: synagogueUpdateError.message }, { status: 500 });
    }
    if (updatesMessaging) {
      const { error: messagingError } = await supabase
        .from("synagogues")
        .update({
          donation_url: donationUrl || null,
          aliyah_message_template: template && template !== DEFAULT_ALIYAH_MESSAGE_TEMPLATE ? template : null
        })
        .eq("id", synagogueId);
      if (messagingError) {
        const missing = /donation_url|aliyah_message_template/i.test(messagingError.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_messaging_columns" : messagingError.message },
          { status: 500 }
        );
      }
    }
    if (payload.halachaSettings) {
      const { error: halachaSettingsError } = await supabase.from("synagogue_halacha_settings").upsert(
        {
          synagogue_id: synagogueId,
          start_date: payload.halachaSettings.startDate,
          source_key: resolveHalachaSourceKey(payload.halachaSettings.sourceKey),
          display_mode: payload.halachaSettings.displayMode
        },
        { onConflict: "synagogue_id" }
      );
      if (halachaSettingsError) {
        return NextResponse.json({ ok: false, error: halachaSettingsError.message }, { status: 500 });
      }
    }
    const minyanNameRows = payload.minyanNames ?? [];
    const touchesHub = minyanNameRows.some((row) => row.isHub !== undefined);
    if (touchesHub) {
      const clearHub = await supabase
        .from("minyanim")
        .update({ is_hub: false, updated_at: new Date().toISOString() })
        .eq("synagogue_id", synagogueId);
      if (clearHub.error && !/is_hub/i.test(clearHub.error.message)) {
        return NextResponse.json({ ok: false, error: clearHub.error.message }, { status: 500 });
      }
    }

    for (const row of minyanNameRows) {
      if (!row.id) continue;
      const trimmedName = row.name?.trim() ?? "";
      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString()
      };
      if (trimmedName) {
        patch.name = trimmedName;
        patch.is_unnamed = false;
      } else if (row.name !== undefined) {
        patch.name = "";
        patch.is_unnamed = true;
      }
      if (row.haftarahMinhag !== undefined) {
        patch.haftarah_minhag = resolveHaftarahMinhag(row.haftarahMinhag);
      }
      if (minyanDonationUrls.has(row.id)) {
        patch.donation_url = minyanDonationUrls.get(row.id) || null;
      }
      if (row.isHub === true) patch.is_hub = true;

      let { error } = await supabase
        .from("minyanim")
        .update(patch)
        .eq("id", row.id)
        .eq("synagogue_id", synagogueId);
      if (error && /is_unnamed|is_hub/i.test(error.message)) {
        delete patch.is_unnamed;
        delete patch.is_hub;
        ({ error } = await supabase
          .from("minyanim")
          .update(patch)
          .eq("id", row.id)
          .eq("synagogue_id", synagogueId));
      }
      if (error) {
        const missing = /donation_url/i.test(error.message);
        return NextResponse.json(
          { ok: false, error: missing ? "missing_minyan_donation_column" : error.message },
          { status: 500 }
        );
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (section === "minyan-create") {
    const name = payload.minyanName?.trim() || "מניין חדש";
    const result = await createOrRevealMinyan(synagogueId, name);
    if (result.error || !result.minyanId) {
      return NextResponse.json({ ok: false, error: result.error ?? "minyan_create_failed" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, revealed: result.revealed, minyanId: result.minyanId });
  }

  if (section === "minyan-delete") {
    const minyanId = await ownedMinyanId(payload.minyanId);
    if (!minyanId) return NextResponse.json({ ok: false, error: "missing_minyan" }, { status: 400 });
    const { error } = await supabase.from("minyanim").delete().eq("id", minyanId).eq("synagogue_id", synagogueId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  const synagogueName = payload.synagogueName?.trim();
  if (!synagogueName) {
    return NextResponse.json({ ok: false, error: "missing_synagogue_name" }, { status: 400 });
  }

  const { error: synagogueUpdateError } = await supabase.from("synagogues").update({ name: synagogueName }).eq("id", synagogueId);
  if (synagogueUpdateError) {
    return NextResponse.json({ ok: false, error: synagogueUpdateError.message }, { status: 500 });
  }

  const incomingMinyanim = payload.minyanim ?? [];
  const halachaSettings = payload.halachaSettings ?? {
    startDate: new Date().toISOString().slice(0, 10),
    sourceKey: "manual",
    displayMode: "summary"
  };
  const existingMinyanRes = await supabase.from("minyanim").select("id").eq("synagogue_id", synagogueId);
  if (existingMinyanRes.error) {
    return NextResponse.json({ ok: false, error: existingMinyanRes.error.message }, { status: 500 });
  }

  const keepIds = new Set(incomingMinyanim.map((m) => m.id).filter(Boolean) as string[]);
  const deleteIds = (existingMinyanRes.data ?? []).map((row) => row.id).filter((id) => !keepIds.has(id));
  if (deleteIds.length) {
    const { error } = await supabase.from("minyanim").delete().in("id", deleteIds);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  for (const minyan of incomingMinyanim) {
    let minyanId = minyan.id;
    if (!minyan.name?.trim()) continue;

    for (const p of minyan.prayerSettings) {
      if (p.mode === "parasha") {
        if (p.category !== "weekday") {
          return NextResponse.json({ ok: false, error: "parasha_mode_weekday_only" }, { status: 400 });
        }
        const usesCatalog =
          !p.parashaKey?.trim() && (p.prayerType === "מנחה" || p.prayerType === "ערבית");
        if (!usesCatalog && (!p.parashaKey?.trim() || !p.fixedTime?.trim())) {
          return NextResponse.json({ ok: false, error: "parasha_requires_key_and_time" }, { status: 400 });
        }
      }
    }

    if (minyanId) {
      const { error } = await supabase
        .from("minyanim")
        .update({
          name: minyan.name.trim(),
          display_style: isDisplayStyle(minyan.displayStyle) ? minyan.displayStyle : "classic",
          display_palette: resolveDisplayPalette(
            isDisplayStyle(minyan.displayStyle) ? minyan.displayStyle : "classic",
            minyan.displayPalette
          ),
          display_font: resolveDisplayFont(minyan.displayFont),
          schedule_times_list: minyan.scheduleTimesListMode === "prayers_only" ? "prayers_only" : "all",
          schedule_zmanim_keys: sanitizeScheduleZmanimKeys(minyan.scheduleZmanimKeys),
          daily_learning_keys: sanitizeDailyLearningKeys(minyan.dailyLearningKeys),
          display_footer_text: minyan.footerText?.trim() ? minyan.footerText.trim() : null,
          haftarah_minhag: resolveHaftarahMinhag(minyan.haftarahMinhag),
          is_active: true
        })
        .eq("id", minyanId)
        .eq("synagogue_id", synagogueId);
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    } else {
      const { data, error } = await supabase
        .from("minyanim")
        .insert({
          synagogue_id: synagogueId,
          name: minyan.name.trim(),
          display_style: isDisplayStyle(minyan.displayStyle) ? minyan.displayStyle : "classic",
          display_palette: resolveDisplayPalette(
            isDisplayStyle(minyan.displayStyle) ? minyan.displayStyle : "classic",
            minyan.displayPalette
          ),
          display_font: resolveDisplayFont(minyan.displayFont),
          schedule_times_list: minyan.scheduleTimesListMode === "prayers_only" ? "prayers_only" : "all",
          schedule_zmanim_keys: sanitizeScheduleZmanimKeys(minyan.scheduleZmanimKeys),
          daily_learning_keys: sanitizeDailyLearningKeys(minyan.dailyLearningKeys),
          display_footer_text: minyan.footerText?.trim() ? minyan.footerText.trim() : null,
          haftarah_minhag: resolveHaftarahMinhag(minyan.haftarahMinhag),
          is_active: true
        })
        .select("id")
        .single();
      if (error || !data) return NextResponse.json({ ok: false, error: error?.message ?? "minyan_create_failed" }, { status: 500 });
      minyanId = data.id;
    }

    const { error: deletePrayerError } = await supabase.from("minyan_prayers").delete().eq("minyan_id", minyanId);
    if (deletePrayerError) return NextResponse.json({ ok: false, error: deletePrayerError.message }, { status: 500 });
    if (minyan.prayerSettings.length) {
      const orderedPrayers = sortPrayersForSave(minyan.prayerSettings);
      const { error: insertPrayerError } = await supabase.from("minyan_prayers").insert(
        orderedPrayers.map((p, index) => ({
          minyan_id: minyanId,
          category: p.category,
          prayer_type: p.prayerType,
          days_of_week: p.category === "weekday" ? (p.daysOfWeek ?? []) : [],
          mode: p.mode,
          fixed_time:
            p.mode === "fixed" || p.mode === "parasha" ? normalizeClockTime(p.fixedTime) : null,
          zman_anchor: p.mode === "relative" ? p.zmanAnchor : null,
          offset_minutes: p.mode === "relative" ? p.offsetMinutes : null,
          round_mode: p.mode === "relative" ? (p.roundMode ?? "none") : "none",
          parasha_key: p.mode === "parasha" ? p.parashaKey?.trim() ?? null : null,
          lock_to_sunday:
            p.mode === "relative" &&
            p.category === "weekday" &&
            (p.prayerType === "מנחה" || p.prayerType === "ערבית") &&
            Boolean(p.lockToSunday),
          sort_order: index + 1
        }))
      );
      if (insertPrayerError) return NextResponse.json({ ok: false, error: insertPrayerError.message }, { status: 500 });
    }

    const { error: deleteScreenError } = await supabase.from("minyan_display_screens").delete().eq("minyan_id", minyanId);
    if (deleteScreenError) return NextResponse.json({ ok: false, error: deleteScreenError.message }, { status: 500 });
    if (minyan.screens.length) {
      const { error: insertScreenError } = await supabase.from("minyan_display_screens").insert(
        minyan.screens.map((s) => ({
          minyan_id: minyanId,
          screen_key: s.screenKey,
          sort_order: s.sortOrder,
          duration_seconds: s.durationSeconds,
          enabled: s.enabled
        }))
      );
      if (insertScreenError) return NextResponse.json({ ok: false, error: insertScreenError.message }, { status: 500 });
    }

    if (!minyanId) {
      return NextResponse.json({ ok: false, error: "minyan_id_missing" }, { status: 500 });
    }

    if (minyan.shabbatAgendaItems) {
      const agendaResult = await saveShabbatAgendaItems(minyanId, minyan.shabbatAgendaItems);
      if (!agendaResult.ok) {
        return NextResponse.json({ ok: false, error: agendaResult.error }, { status: 500 });
      }
    }
  }

  const { error: halachaSettingsError } = await supabase.from("synagogue_halacha_settings").upsert(
    {
      synagogue_id: synagogueId,
      start_date: halachaSettings.startDate,
      source_key: resolveHalachaSourceKey(halachaSettings.sourceKey),
      display_mode: halachaSettings.displayMode
    },
    { onConflict: "synagogue_id" }
  );
  if (halachaSettingsError) {
    return NextResponse.json({ ok: false, error: halachaSettingsError.message }, { status: 500 });
  }

  if (payload.bulletinItems) {
    const bulletinResult = await saveBulletinItems(synagogueId, payload.bulletinItems);
    if (!bulletinResult.ok) {
      return NextResponse.json({ ok: false, error: bulletinResult.error }, { status: 500 });
    }
  }

  const cookieStore = await cookies();
  cookieStore.set("synagogue_id", synagogueId, { path: "/", httpOnly: false, sameSite: "lax", maxAge: 60 * 60 * 24 * 180 });

  return NextResponse.json({ ok: true });
}

