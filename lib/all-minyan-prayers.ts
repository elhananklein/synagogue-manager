import {
  applyFridayAgendaMinchaTime,
  buildPrayerScheduleForDay
} from "@/lib/build-prayer-schedule";
import { addDaysIsoDate } from "@/lib/hebcal";
import type { DisplaySnapshot } from "@/lib/hebcal";
import type { PrayerSetting } from "@/lib/display-config";
import { displayMinyanName } from "@/lib/minyan-flags";
import { normalizeClockTime } from "@/lib/parasha-prayer-catalog";
import { getParashaPrayerCatalog } from "@/lib/parasha-prayer-catalog-db";
import { isChagOnDate, isErevShabbatonDate } from "@/lib/sacred-occasion";
import { getPublishedShabbatAgendaItems } from "@/lib/shabbat-agenda";
import { erevMinchaTimeFromShabbatAgenda } from "@/lib/shabbat-schedule-periods";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export type AllMinyanPrayerEntry = {
  hall: string;
  label: string;
  time: string;
  prayerType?: string;
};

export type AllMinyanPrayerGroup = {
  time: string;
  /** יותר מאולם אחד באותה שעה */
  shared: boolean;
  entries: AllMinyanPrayerEntry[];
};

export type AllMinyanPrayersBoardData = {
  title: string;
  groups: AllMinyanPrayerGroup[];
};

function minutesOf(time: string) {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (!m) return 9999;
  return Number(m[1]) * 60 + Number(m[2]);
}

function jsWeekdayFromIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, 12, 0, 0)).getUTCDay();
}

function mapPrayerRows(rows: Array<Record<string, unknown>>, minyanId: string): PrayerSetting[] {
  return rows
    .filter((p) => String(p.minyan_id) === minyanId)
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
    .map((p) => ({
      category: p.category as PrayerSetting["category"],
      prayerType: p.prayer_type as PrayerSetting["prayerType"],
      daysOfWeek: Array.isArray(p.days_of_week) ? p.days_of_week.map((d) => Number(d)) : [],
      mode: p.mode as PrayerSetting["mode"],
      fixedTime: normalizeClockTime(p.fixed_time as string | null),
      zmanAnchor: (p.zman_anchor as string | null) ?? null,
      offsetMinutes: (p.offset_minutes as number | null) ?? null,
      roundMode: (p.round_mode as PrayerSetting["roundMode"]) ?? "none",
      parashaKey: typeof p.parasha_key === "string" && p.parasha_key.trim() ? p.parasha_key.trim() : null,
      lockToSunday: Boolean(p.lock_to_sunday)
    }));
}

/** בונה לוח תפילות מרוכז מכל האולמות (לא כולל מניין המבואה). */
export async function buildAllMinyanPrayersBoard(input: {
  synagogueId: string;
  hubMinyanId: string | null;
  viewIso: string;
  snapshot: DisplaySnapshot;
  synagogueName: string;
}): Promise<AllMinyanPrayersBoardData | null> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return null;

  const minyanRes = await supabase
    .from("minyanim")
    .select("id, name, is_unnamed, is_hub, is_active")
    .eq("synagogue_id", input.synagogueId)
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  if (minyanRes.error) return null;

  const halls = (
    (minyanRes.data ?? []) as Array<{
      id: string;
      name: string;
      is_unnamed?: boolean;
      is_hub?: boolean;
    }>
  ).filter((m) => {
    if (input.hubMinyanId && m.id === input.hubMinyanId) return false;
    if (m.is_hub) return false;
    return true;
  });
  if (halls.length < 2) return null;

  const ids = halls.map((h) => h.id);
  const prayersRes = await supabase
    .from("minyan_prayers")
    .select(
      "id, minyan_id, category, prayer_type, days_of_week, mode, fixed_time, zman_anchor, offset_minutes, round_mode, sort_order, parasha_key, lock_to_sunday"
    )
    .in("minyan_id", ids);
  if (prayersRes.error) return null;

  const jsDay = jsWeekdayFromIsoDate(input.viewIso);
  const nextIso = addDaysIsoDate(input.viewIso, 1);
  const sundayIso = addDaysIsoDate(input.viewIso, -jsDay);
  const entries: AllMinyanPrayerEntry[] = [];

  for (const hall of halls) {
    const settings = mapPrayerRows((prayersRes.data ?? []) as Array<Record<string, unknown>>, hall.id);
    if (!settings.length) continue;
    const [catalog, agendaItems] = await Promise.all([
      getParashaPrayerCatalog(hall.id),
      getPublishedShabbatAgendaItems(hall.id)
    ]);
    let slots = buildPrayerScheduleForDay(
      settings,
      input.snapshot.zmanimSourceTimes,
      jsDay,
      jsDay === 6,
      input.snapshot.parashaCatalogKey ?? input.snapshot.parasha ?? null,
      input.snapshot.zmanimSourceTimes,
      catalog,
      {
        treatAsErev: isErevShabbatonDate(input.viewIso),
        isChag: isChagOnDate(nextIso),
        isChagDay: isChagOnDate(input.viewIso)
      }
    );
    void sundayIso;
    const fridayAgendaMincha = erevMinchaTimeFromShabbatAgenda(agendaItems);
    slots = applyFridayAgendaMinchaTime(
      slots,
      isErevShabbatonDate(input.viewIso) || jsDay === 5,
      fridayAgendaMincha,
      isChagOnDate(nextIso)
    );

    const hallName = displayMinyanName(hall.name, {
      isUnnamed: Boolean(hall.is_unnamed),
      synagogueName: input.synagogueName,
      fallback: "אולם"
    });
    for (const slot of slots) {
      if (!slot.time?.trim()) continue;
      entries.push({
        hall: hallName,
        label: slot.label,
        time: slot.time,
        prayerType: slot.prayerType
      });
    }
  }

  if (!entries.length) return null;

  const byTime = new Map<string, AllMinyanPrayerEntry[]>();
  for (const entry of entries) {
    const list = byTime.get(entry.time) ?? [];
    list.push(entry);
    byTime.set(entry.time, list);
  }

  const groups: AllMinyanPrayerGroup[] = [...byTime.entries()]
    .sort((a, b) => minutesOf(a[0]) - minutesOf(b[0]))
    .map(([time, list]) => {
      const hallsAtTime = new Set(list.map((e) => e.hall));
      return {
        time,
        shared: hallsAtTime.size > 1,
        entries: list.sort((a, b) => a.hall.localeCompare(b.hall, "he") || a.label.localeCompare(b.label, "he"))
      };
    });

  return {
    title: "תפילות בכל האולמות",
    groups
  };
}
