import { NextResponse } from "next/server";
import {
  addDaysIso,
  aliyahOccasionTitle,
  formatAliyahCivilDate,
  hebrewDateLabelForIso,
  jerusalemTodayIso,
  saturdayOnOrAfter
} from "@/lib/aliyah-slots";
import { listCongregants, listSynagogueMinyanOptions } from "@/lib/congregant-db";
import {
  congregantDisplayName,
  congregantPrayerName,
  type CongregantMinyanOption,
  type CongregantRecord
} from "@/lib/congregant-types";
import { isIsoDate } from "@/lib/hebrew-civil-date";
import { SERVICE_DUTY_CLIENT_ERRORS } from "@/lib/service-duty-errors";
import { getCongregantServicePrefs, type ServiceDutySlot } from "@/lib/service-duty-db";
import {
  EMPTY_SERVICE_DUTY_PREFS,
  SERVICE_DUTY_ROLE_KEYS,
  isServiceDutyRoleKey,
  type ServiceDutyPrefs
} from "@/lib/service-duty-roles";

/** מתפלל כפי שהוא נשלח לדפי התורנויות. */
export type DutyCongregantOption = {
  id: string;
  firstName: string;
  displayName: string;
  prayerName: string;
  phone: string;
  minyanId: string | null;
  isActive: boolean;
  isGuest: boolean;
  messagesConsent: boolean;
  prefs: ServiceDutyPrefs;
};

export type DutyOccasion = { iso: string; label: string };

export type DutyDateMeta = {
  serviceDate: string;
  civilDate: string;
  hebrewDate: string;
  parashaLabel: string;
};

export function dutyErrorResponse(error: string) {
  return NextResponse.json(
    { ok: false, error },
    { status: SERVICE_DUTY_CLIENT_ERRORS.has(error) ? 400 : 500 }
  );
}

/** אחרי 19:00 — מתחילים מהיום הבא (מוצאי שבת → השבת הבאה). */
export function dutyStartIso(now = new Date()) {
  const today = jerusalemTodayIso(now);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false }).format(now)
  );
  return hour >= 19 ? addDaysIso(today, 1) : today;
}

export function nextShabbatIso(now = new Date()) {
  return saturdayOnOrAfter(dutyStartIso(now));
}

/** שם הפרשה/החג בלי שנה — לשימוש בהודעות ובדוחות. */
export function parashaNameForIso(iso: string) {
  return aliyahOccasionTitle(iso)
    .replace(/\s+\S*״\S*$/, "")
    .trim();
}

export function dutyDateMeta(iso: string): DutyDateMeta {
  return {
    serviceDate: iso,
    civilDate: formatAliyahCivilDate(iso),
    hebrewDate: hebrewDateLabelForIso(iso),
    parashaLabel: aliyahOccasionTitle(iso)
  };
}

/** רשימת שבתות לבחירה (קצת אחורה + כשנה קדימה). */
export function listShabbatOccasions(includeIso?: string, weeksBack = 3, weeksAhead = 60): DutyOccasion[] {
  const first = saturdayOnOrAfter(addDaysIso(dutyStartIso(), -7 * weeksBack));
  const out: DutyOccasion[] = [];
  for (let i = 0; i < weeksBack + weeksAhead; i += 1) {
    const iso = addDaysIso(first, i * 7);
    out.push({ iso, label: aliyahOccasionTitle(iso) || iso });
  }
  if (includeIso && isIsoDate(includeIso) && !out.some((item) => item.iso === includeIso)) {
    out.push({ iso: includeIso, label: aliyahOccasionTitle(includeIso) || includeIso });
    out.sort((a, b) => a.iso.localeCompare(b.iso));
  }
  return out;
}

export function toDutyCongregantOption(
  row: CongregantRecord,
  prefs: Map<string, ServiceDutyPrefs>
): DutyCongregantOption {
  return {
    id: row.id,
    firstName: row.nickname.trim() || row.firstName.trim(),
    displayName: congregantDisplayName(row),
    prayerName: congregantPrayerName(row),
    phone: row.phone,
    minyanId: row.minyanId,
    isActive: row.isActive,
    isGuest: row.isGuest,
    messagesConsent: row.messagesConsent,
    prefs: prefs.get(row.id) ?? { ...EMPTY_SERVICE_DUTY_PREFS }
  };
}

export type DutyContext = {
  minyanim: CongregantMinyanOption[];
  congregants: CongregantRecord[];
  prefs: Map<string, ServiceDutyPrefs>;
  options: DutyCongregantOption[];
  warning: string | null;
  error: string | null;
};

export async function loadDutyContext(synagogueId: string): Promise<DutyContext> {
  const [list, minyanim] = await Promise.all([listCongregants(synagogueId), listSynagogueMinyanOptions(synagogueId)]);
  if (list.error) {
    return { minyanim, congregants: [], prefs: new Map(), options: [], warning: null, error: list.error };
  }
  const prefsRes = await getCongregantServicePrefs(list.rows.map((row) => row.id));
  const warning = prefsRes.error === "missing_service_duty_tables" ? prefsRes.error : null;
  if (prefsRes.error && !warning) {
    return { minyanim, congregants: list.rows, prefs: new Map(), options: [], warning: null, error: prefsRes.error };
  }
  const options = list.rows
    .map((row) => toDutyCongregantOption(row, prefsRes.map))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "he"));
  return { minyanim, congregants: list.rows, prefs: prefsRes.map, options, warning, error: null };
}

export function resolveDutyMinyanId(minyanim: CongregantMinyanOption[], requested: string | null | undefined) {
  const wanted = requested?.trim() ?? "";
  if (wanted) return minyanim.some((item) => item.id === wanted) ? wanted : "";
  return minyanim[0]?.id ?? "";
}

/** ממיר גוף בקשה לחמשת התפקידים; מחזיר null אם הגוף לא תקין. */
export function parseDutySlots(
  raw: unknown,
  validCongregantIds: Set<string>
): { slots: ServiceDutySlot[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "invalid_body" };
  const byRole = new Map<string, ServiceDutySlot>();
  for (const item of raw) {
    if (!item || typeof item !== "object") return { error: "invalid_body" };
    const row = item as Record<string, unknown>;
    const roleKey = String(row.roleKey ?? "");
    if (!isServiceDutyRoleKey(roleKey)) return { error: "invalid_role" };
    const congregantId =
      typeof row.congregantId === "string" && row.congregantId.trim() ? row.congregantId.trim() : null;
    if (congregantId && !validCongregantIds.has(congregantId)) return { error: "invalid_congregant" };
    const guestName = congregantId ? "" : String(row.guestName ?? "").trim().slice(0, 120);
    byRole.set(roleKey, {
      roleKey,
      congregantId,
      guestName,
      locked: row.locked === true,
      notes: String(row.notes ?? "").trim().slice(0, 500)
    });
  }
  return {
    slots: SERVICE_DUTY_ROLE_KEYS.map(
      (roleKey) =>
        byRole.get(roleKey) ?? { roleKey, congregantId: null, guestName: "", locked: false, notes: "" }
    )
  };
}
