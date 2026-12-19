import {
  addDaysIso,
  aliyahDayKind,
  jerusalemTodayIso,
  listAliyahOccasionOptions,
  parashaOrChagLabel
} from "@/lib/aliyah-slots";
import type { CongregantRecord } from "@/lib/congregant-types";
import { congregantDisplayName, congregantPrayerName } from "@/lib/congregant-types";
import { listServiceDutyActuals, type ServiceDutyActual } from "@/lib/service-duty-db";
import {
  SERVICE_DUTY_ROLES,
  type ServiceDutyPrefs,
  type ServiceDutyRoleKey
} from "@/lib/service-duty-roles";

export type ServiceDutyQueueEntry = {
  congregantId: string;
  name: string;
  timesLastYear: number;
  lastServiceDate: string | null;
  lastParashaLabel: string | null;
  weeksSince: number | null;
};

export type ServiceDutyRecentEntry = {
  name: string;
  serviceDate: string;
  congregantId: string | null;
};

function weeksBetween(fromIso: string, toIso: string) {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / (7 * 86400000));
}

export function candidatesForRole(
  congregants: CongregantRecord[],
  prefs: Map<string, ServiceDutyPrefs>,
  roleKey: ServiceDutyRoleKey
) {
  const prefField = SERVICE_DUTY_ROLES.find((r) => r.key === roleKey)?.prefKey;
  if (!prefField) return [];
  return congregants.filter((c) => {
    if (!c.isActive || c.isGuest) return false;
    const p = prefs.get(c.id);
    return Boolean(p?.[prefField]);
  });
}

export async function buildServiceDutyQueue(input: {
  minyanId: string;
  roleKey: ServiceDutyRoleKey;
  congregants: CongregantRecord[];
  prefs: Map<string, ServiceDutyPrefs>;
  asOfIso?: string;
}): Promise<{ entries: ServiceDutyQueueEntry[]; error: string | null }> {
  const asOf = input.asOfIso ?? jerusalemTodayIso();
  const since = addDaysIso(asOf, -400);
  const actuals = await listServiceDutyActuals(input.minyanId, {
    roleKey: input.roleKey,
    sinceIso: since,
    limit: 2000
  });
  if (actuals.error) return { entries: [], error: actuals.error };

  const yearAgo = addDaysIso(asOf, -366);
  const lastByCongregant = new Map<string, ServiceDutyActual>();
  const yearCount = new Map<string, number>();
  for (const row of actuals.rows) {
    if (!row.congregantId) continue;
    if (!lastByCongregant.has(row.congregantId)) lastByCongregant.set(row.congregantId, row);
    if (row.serviceDate >= yearAgo) {
      yearCount.set(row.congregantId, (yearCount.get(row.congregantId) ?? 0) + 1);
    }
  }

  const candidates = candidatesForRole(input.congregants, input.prefs, input.roleKey);
  const entries: ServiceDutyQueueEntry[] = candidates.map((c) => {
    const last = lastByCongregant.get(c.id) ?? null;
    return {
      congregantId: c.id,
      name: congregantDisplayName(c),
      timesLastYear: yearCount.get(c.id) ?? 0,
      lastServiceDate: last?.serviceDate ?? null,
      lastParashaLabel: last?.parashaLabel || null,
      weeksSince: last?.serviceDate ? weeksBetween(last.serviceDate, asOf) : null
    };
  });

  entries.sort((a, b) => {
    if (a.lastServiceDate == null && b.lastServiceDate == null) return a.name.localeCompare(b.name, "he");
    if (a.lastServiceDate == null) return -1;
    if (b.lastServiceDate == null) return 1;
    if (a.lastServiceDate !== b.lastServiceDate) return a.lastServiceDate.localeCompare(b.lastServiceDate);
    return a.name.localeCompare(b.name, "he");
  });

  return { entries, error: null };
}

export async function buildAnimRecent(
  minyanId: string,
  congregants: CongregantRecord[],
  limit = 10
): Promise<{ entries: ServiceDutyRecentEntry[]; error: string | null }> {
  const actuals = await listServiceDutyActuals(minyanId, { roleKey: "anim_zemirot", limit });
  if (actuals.error) return { entries: [], error: actuals.error };
  const byId = new Map(congregants.map((c) => [c.id, c]));
  return {
    entries: actuals.rows.slice(0, limit).map((row) => {
      const c = row.congregantId ? byId.get(row.congregantId) : null;
      return {
        name: c ? congregantDisplayName(c) : row.guestName || "אורח",
        serviceDate: row.serviceDate,
        congregantId: row.congregantId
      };
    }),
    error: null
  };
}

export function formatDutyPersonName(
  congregant: CongregantRecord | null | undefined,
  guestName: string,
  style: "prayer" | "full" | "first"
) {
  if (guestName.trim()) return guestName.trim();
  if (!congregant) return "";
  if (style === "full") return congregantDisplayName(congregant);
  if (style === "first") return congregant.firstName.trim();
  return congregantPrayerName(congregant);
}

/** שבתות בטווח לתכנון תקופתי */
export function listShabbatDatesInRange(fromIso: string, untilIso: string) {
  const mid = fromIso;
  const pad = Math.max(7, Math.ceil((Date.parse(`${untilIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86400000) + 7);
  return listAliyahOccasionOptions(mid, pad)
    .filter((o) => o.iso >= fromIso && o.iso <= untilIso && aliyahDayKind(o.iso) === "shabbat")
    .map((o) => o.iso);
}

export { parashaOrChagLabel };
