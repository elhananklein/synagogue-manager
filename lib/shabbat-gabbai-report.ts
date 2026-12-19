import { HDate, HebrewCalendar } from "@hebcal/core";
import {
  addDaysIso,
  aliyahDayKind,
  hebrewDateLabelForIso,
  jerusalemTodayIso,
  listAliyahOccasionOptions,
  parashaOrChagLabel,
  saturdayOnOrAfter
} from "@/lib/aliyah-slots";
import { loadAliyahSheet } from "@/lib/aliyah-db";
import { getAliyahPlan, loadAliyahPlanContext } from "@/lib/aliyah-plan-db";
import { CHIYUV_KIND_LABELS, type ChiyuvKind } from "@/lib/aliyah-plan-types";
import {
  congregantDisplayName,
  type CongregantRecord,
  type CongregantTribe
} from "@/lib/congregant-types";
import { getDisplayConfig } from "@/lib/display-config";
import { formatHmTime, getDisplaySnapshot } from "@/lib/hebcal";
import {
  hebrewDayLetters,
  hebrewMonthLabel,
  isValidHebrewDate,
  type HebrewBirthDate
} from "@/lib/hebrew-civil-date";
import {
  getCongregantServicePrefs,
  getServiceDutyActualsForDate,
  getServiceDutyPlan
} from "@/lib/service-duty-db";
import {
  buildAnimRecent,
  buildServiceDutyQueue,
  candidatesForRole,
  formatDutyPersonName
} from "@/lib/service-duty-queue";
import {
  SERVICE_DUTY_ROLES,
  serviceDutyRoleLabel,
  type ServiceDutyRoleKey
} from "@/lib/service-duty-roles";

export type ReportChiyuvRow = {
  name: string;
  kindLabel: string;
  whenLabel: string;
  assignedLabel: string | null;
};

export type ReportQueueEntry = {
  name: string;
  timesLastYear: number;
  lastLabel: string;
  sinceLabel: string;
  detail?: string;
};

export type ReportUpcomingShabbat = {
  iso: string;
  title: string;
  hebrewDate: string;
  times: { candles: string | null; sunset: string | null; havdalah: string | null };
  chiyuvim: ReportChiyuvRow[];
  duties: Array<{ roleKey: ServiceDutyRoleKey; label: string; name: string }>;
};

export type ReportPastShabbat = {
  iso: string;
  title: string;
  hebrewDate: string;
  hazanim: Array<{ label: string; name: string }>;
  olim: Array<{ label: string; name: string }>;
};

export type ShabbatGabbaiReport = {
  synagogueName: string;
  minyanName: string;
  producedAtIso: string;
  producedHebrew: string;
  upcoming: ReportUpcomingShabbat[];
  aliyahQueues: { tribe: CongregantTribe; label: string; entries: ReportQueueEntry[] }[];
  chazanQueue: ReportQueueEntry[];
  animQueue: ReportQueueEntry[];
  animRecent: Array<{ name: string; serviceDate: string; hebrewDate: string }>;
  past: ReportPastShabbat[];
};

function weeksBetween(fromIso: string, toIso: string) {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / (7 * 86400000));
}

function sinceLabel(weeks: number | null) {
  if (weeks == null) return "טרם שימש";
  if (weeks <= 0) return "השבת";
  if (weeks === 1) return "שבת אחת";
  return `${weeks} ש'`;
}

function hebrewDayMonthFromIso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return "";
  const hd = new HDate(new Date(y, m - 1, d, 12, 0, 0, 0));
  return `${hebrewDayLetters(hd.getDate())} ${hebrewMonthLabel(hd.getMonth(), hd.getFullYear())}`;
}

function birthdayIsos(original: HebrewBirthDate, serviceIso: string): string[] {
  if (!isValidHebrewDate(original)) return [];
  const source = new HDate(original.day, original.month, original.year);
  const center = new HDate(new Date(`${serviceIso}T12:00:00`)).getFullYear();
  const out: string[] = [];
  for (const hy of [center - 1, center, center + 1]) {
    if (hy <= original.year) continue;
    const hd = HebrewCalendar.getBirthdayOrAnniversary(hy, source);
    if (!hd) continue;
    const gy = hd.greg().getFullYear();
    const gm = String(hd.greg().getMonth() + 1).padStart(2, "0");
    const gd = String(hd.greg().getDate()).padStart(2, "0");
    out.push(`${gy}-${gm}-${gd}`);
  }
  return out;
}

function ageOnBirthday(birth: HebrewBirthDate, birthdayIso: string) {
  const [y] = birthdayIso.split("-").map(Number);
  if (!y) return null;
  const hd = new HDate(new Date(`${birthdayIso}T12:00:00`));
  return hd.getFullYear() - birth.year;
}

function extractWhenFromReason(reason: string) {
  const match = /·\s*([^\n]+)$/.exec(reason.trim());
  return match?.[1]?.trim() || "";
}

async function shabbatTimes(synagogueId: string, saturdayIso: string) {
  const config = await getDisplayConfig(synagogueId);
  const fridayIso = addDaysIso(saturdayIso, -1);
  try {
    const [fri, sat] = await Promise.all([
      getDisplaySnapshot(fridayIso, {
        omitDailyLearning: true,
        lockCivilIso: true,
        location: config.location
      }),
      getDisplaySnapshot(saturdayIso, {
        omitDailyLearning: true,
        lockCivilIso: true,
        location: config.location
      })
    ]);
    const sunsetIso = fri.zmanimSourceTimes?.sunset;
    return {
      candles: sat.candleLighting || fri.candleLighting,
      sunset: sunsetIso ? formatHmTime(sunsetIso) : null,
      havdalah: sat.havdalah
    };
  } catch {
    return { candles: null, sunset: null, havdalah: null };
  }
}

function buildAliyahQueues(
  congregants: CongregantRecord[],
  history: Array<{ serviceDate: string; congregantId: string }>,
  asOf: string
) {
  const yearAgo = addDaysIso(asOf, -366);
  const lastById = new Map<string, string>();
  const yearCount = new Map<string, number>();
  for (const row of history) {
    if (row.serviceDate >= asOf) continue;
    const prev = lastById.get(row.congregantId);
    if (!prev || row.serviceDate > prev) lastById.set(row.congregantId, row.serviceDate);
    if (row.serviceDate >= yearAgo) {
      yearCount.set(row.congregantId, (yearCount.get(row.congregantId) ?? 0) + 1);
    }
  }

  const pool = congregants.filter(
    (c) => c.isActive && !c.isGuest && c.receivesAliyah && c.registrationStatus !== "pending" && c.gender === "male"
  );

  const groups: { tribe: CongregantTribe; label: string }[] = [
    { tribe: "kohen", label: "כהנים" },
    { tribe: "levi", label: "לויים" },
    { tribe: "yisrael", label: "ישראלים" }
  ];

  return groups.map(({ tribe, label }) => {
    const entries: ReportQueueEntry[] = pool
      .filter((c) => c.tribe === tribe)
      .map((c) => {
        const last = lastById.get(c.id) ?? null;
        const weeks = last ? weeksBetween(last, asOf) : null;
        return {
          name: congregantDisplayName(c),
          timesLastYear: yearCount.get(c.id) ?? 0,
          lastLabel: last ? parashaOrChagLabel(last) || hebrewDateLabelForIso(last) : "—",
          sinceLabel: weeks == null ? "טרם עלה" : sinceLabel(weeks)
        };
      })
      .sort((a, b) => {
        const score = (label: string) => (label === "טרם עלה" ? 10_000 : Number.parseInt(label, 10) || 0);
        const diff = score(b.sinceLabel) - score(a.sinceLabel);
        if (diff) return diff;
        return a.name.localeCompare(b.name, "he");
      });
    return { tribe, label, entries };
  });
}

async function buildUnifiedChazanQueue(
  minyanId: string,
  congregants: CongregantRecord[],
  prefs: Map<string, import("@/lib/service-duty-roles").ServiceDutyPrefs>,
  asOf: string
) {
  const candidates = candidatesForRole(congregants, prefs, "chazan_kabbalat");
  const { listServiceDutyActuals } = await import("@/lib/service-duty-db");
  const actuals = await listServiceDutyActuals(minyanId, { sinceIso: addDaysIso(asOf, -400), limit: 3000 });
  const lastActual = new Map<string, { date: string; roleKey: ServiceDutyRoleKey; parasha: string; weeks: number }>();
  const yearAgo = addDaysIso(asOf, -366);
  const yearCount = new Map<string, number>();
  for (const row of actuals.rows) {
    if (!row.congregantId || !row.roleKey.startsWith("chazan_")) continue;
    if (row.serviceDate >= yearAgo) {
      yearCount.set(row.congregantId, (yearCount.get(row.congregantId) ?? 0) + 1);
    }
    const prev = lastActual.get(row.congregantId);
    if (!prev || row.serviceDate > prev.date) {
      lastActual.set(row.congregantId, {
        date: row.serviceDate,
        roleKey: row.roleKey,
        parasha: row.parashaLabel || parashaOrChagLabel(row.serviceDate),
        weeks: weeksBetween(row.serviceDate, asOf)
      });
    }
  }

  const entries: ReportQueueEntry[] = candidates.map((c) => {
    const last = lastActual.get(c.id);
    return {
      name: congregantDisplayName(c),
      timesLastYear: yearCount.get(c.id) ?? 0,
      lastLabel: last ? last.parasha : "—",
      sinceLabel: last ? sinceLabel(last.weeks) : "טרם שימש",
      detail: last ? serviceDutyRoleLabel(last.roleKey).replace(/^חזן\s+/, "") : undefined
    };
  });
  entries.sort((a, b) => {
    if (a.sinceLabel === "טרם שימש" && b.sinceLabel !== "טרם שימש") return -1;
    if (b.sinceLabel === "טרם שימש" && a.sinceLabel !== "טרם שימש") return 1;
    const aw = Number.parseInt(a.sinceLabel, 10);
    const bw = Number.parseInt(b.sinceLabel, 10);
    if (Number.isFinite(aw) && Number.isFinite(bw) && aw !== bw) return bw - aw;
    return a.name.localeCompare(b.name, "he");
  });
  return entries;
}

async function collectChiyuvRows(
  synagogueId: string,
  minyanId: string,
  serviceDate: string,
  congregants: CongregantRecord[]
): Promise<ReportChiyuvRow[]> {
  const planRes = await getAliyahPlan(synagogueId, minyanId, serviceDate);
  const plan = planRes.plan;
  const byId = new Map(congregants.map((c) => [c.id, c]));
  const assignedByCongregant = new Map<string, string>();
  if (plan) {
    for (const slot of plan.slots) {
      if (slot.primary?.congregantId) assignedByCongregant.set(slot.primary.congregantId, slot.label);
    }
  }

  const rows: ReportChiyuvRow[] = [];
  const seen = new Set<string>();

  const push = (id: string, kindLabel: string, whenLabel: string, reasonName?: string) => {
    const key = `${id}|${kindLabel}|${whenLabel}`;
    if (seen.has(key)) return;
    seen.add(key);
    const person = byId.get(id);
    rows.push({
      name: reasonName || (person ? congregantDisplayName(person) : "מתפלל"),
      kindLabel,
      whenLabel,
      assignedLabel: assignedByCongregant.get(id) ?? null
    });
  };

  if (plan) {
    for (const slot of plan.slots) {
      if (!slot.primary?.chiyuv) continue;
      push(
        slot.primary.congregantId,
        CHIYUV_KIND_LABELS[slot.primary.chiyuv as ChiyuvKind] || "חיוב",
        extractWhenFromReason(slot.primary.reason) || hebrewDayMonthFromIso(serviceDate)
      );
    }
    for (const item of plan.unplaced) {
      push(item.congregantId, CHIYUV_KIND_LABELS[item.kind] || "חיוב", extractWhenFromReason(item.reason) || hebrewDayMonthFromIso(serviceDate), item.name);
    }
    for (const h of plan.hashkavot) {
      push(
        h.congregantId,
        `יארצייט ל${h.relationLabel}${h.personName ? ` ${h.personName}` : ""}`,
        h.dateLabel
      );
    }
  }

  // ימי הולדת שחלים בשבוע השבת (עד שבת זו), כולל נשים — כמו בדוגמה
  for (const c of congregants) {
    if (!c.isActive || c.isGuest) continue;
    if (c.minyanId && c.minyanId !== minyanId) continue;
    const birth = { year: c.hebrewBirthYear, month: c.hebrewBirthMonth, day: c.hebrewBirthDay };
    if (!isValidHebrewDate(birth)) continue;
    for (const iso of birthdayIsos(birth, serviceDate)) {
      if (saturdayOnOrAfter(iso) !== serviceDate) continue;
      const age = ageOnBirthday(birth, iso);
      push(c.id, age != null ? `יום הולדת (${age})` : "יום הולדת", hebrewDayMonthFromIso(iso));
    }
  }

  return rows;
}

async function pastShabbatBlock(
  synagogueId: string,
  minyanId: string,
  iso: string,
  congregants: CongregantRecord[]
): Promise<ReportPastShabbat> {
  const byId = new Map(congregants.map((c) => [c.id, c]));
  const [plan, actuals, sheet] = await Promise.all([
    getServiceDutyPlan(synagogueId, minyanId, iso),
    getServiceDutyActualsForDate(minyanId, iso),
    loadAliyahSheet(synagogueId, minyanId, iso)
  ]);

  const hazanim: Array<{ label: string; name: string }> = [];
  const dutyRoles: ServiceDutyRoleKey[] = [
    "chazan_kabbalat",
    "chazan_shacharit",
    "chazan_musaf",
    "anim_zemirot"
  ];
  for (const roleKey of dutyRoles) {
    const actual = actuals.rows.find((r) => r.roleKey === roleKey);
    const slot = plan.plan?.slots.find((s) => s.roleKey === roleKey);
    const congregantId = actual?.congregantId ?? slot?.congregantId ?? null;
    const guest = actual?.guestName || slot?.guestName || "";
    const c = congregantId ? byId.get(congregantId) : null;
    const name = formatDutyPersonName(c, guest, "full") || "—";
    const short =
      roleKey === "chazan_kabbalat"
        ? "קבלת שבת"
        : roleKey === "chazan_shacharit"
          ? "שחרית"
          : roleKey === "chazan_musaf"
            ? "מוסף"
            : "אנעים זמירות";
    hazanim.push({ label: short, name });
  }

  const olim: Array<{ label: string; name: string }> = [];
  for (const slot of sheet.sheet?.slots ?? []) {
    if (!slot.congregantId && !slot.notes) continue;
    const c = slot.congregantId ? byId.get(slot.congregantId) : null;
    olim.push({
      label: slot.label,
      name: c ? congregantDisplayName(c) : "—"
    });
  }

  return {
    iso,
    title: parashaOrChagLabel(iso) || "שבת",
    hebrewDate: hebrewDateLabelForIso(iso),
    hazanim,
    olim
  };
}

export async function buildShabbatGabbaiReport(input: {
  synagogueId: string;
  minyanId: string;
  upcomingWeeks?: number;
  pastWeeks?: number;
}): Promise<{ report: ShabbatGabbaiReport | null; error?: string }> {
  const upcomingWeeks = Math.min(8, Math.max(1, input.upcomingWeeks ?? 2));
  const pastWeeks = Math.min(8, Math.max(0, input.pastWeeks ?? 4));
  const today = jerusalemTodayIso();

  const config = await getDisplayConfig(input.synagogueId, input.minyanId);
  const contextRes = await loadAliyahPlanContext(input.synagogueId, today);
  if (!contextRes.context) return { report: null, error: contextRes.error || "load_failed" };
  const congregants = contextRes.context.congregants;
  const prefs = await getCongregantServicePrefs(congregants.map((c) => c.id));

  const upcomingOpts = listAliyahOccasionOptions(today, upcomingWeeks * 7 + 14)
    .filter((o) => o.iso >= today && aliyahDayKind(o.iso) === "shabbat")
    .slice(0, upcomingWeeks);

  const pastOpts = listAliyahOccasionOptions(today, pastWeeks * 7 + 21)
    .filter((o) => o.iso < today && aliyahDayKind(o.iso) === "shabbat")
    .slice(-pastWeeks);

  const upcoming: ReportUpcomingShabbat[] = [];
  for (const shabbat of upcomingOpts) {
    const [times, chiyuvim, dutyPlan] = await Promise.all([
      shabbatTimes(input.synagogueId, shabbat.iso),
      collectChiyuvRows(input.synagogueId, input.minyanId, shabbat.iso, congregants),
      getServiceDutyPlan(input.synagogueId, input.minyanId, shabbat.iso)
    ]);
    const byId = new Map(congregants.map((c) => [c.id, c]));
    const duties = SERVICE_DUTY_ROLES.map((role) => {
      const slot = dutyPlan.plan?.slots.find((s) => s.roleKey === role.key);
      const c = slot?.congregantId ? byId.get(slot.congregantId) : null;
      return {
        roleKey: role.key,
        label: role.label,
        name: formatDutyPersonName(c, slot?.guestName ?? "", "full")
      };
    }).filter((d) => d.name);
    upcoming.push({
      iso: shabbat.iso,
      title: parashaOrChagLabel(shabbat.iso) || shabbat.label,
      hebrewDate: hebrewDateLabelForIso(shabbat.iso),
      times,
      chiyuvim,
      duties
    });
  }

  const aliyahQueues = buildAliyahQueues(congregants.filter((c) => !c.minyanId || c.minyanId === input.minyanId), contextRes.context.history, today);
  const chazanQueue = await buildUnifiedChazanQueue(input.minyanId, congregants, prefs.map, today);
  const animQ = await buildServiceDutyQueue({
    minyanId: input.minyanId,
    roleKey: "anim_zemirot",
    congregants,
    prefs: prefs.map,
    asOfIso: today
  });
  const animQueue: ReportQueueEntry[] = (animQ.entries ?? []).map((e) => ({
    name: e.name,
    timesLastYear: e.timesLastYear,
    lastLabel: e.lastParashaLabel || (e.lastServiceDate ? hebrewDateLabelForIso(e.lastServiceDate) : "—"),
    sinceLabel: sinceLabel(e.weeksSince)
  }));
  const animRecentRes = await buildAnimRecent(input.minyanId, congregants, 10);
  const animRecent = (animRecentRes.entries ?? []).map((e) => ({
    name: e.name,
    serviceDate: e.serviceDate,
    hebrewDate: hebrewDateLabelForIso(e.serviceDate)
  }));

  const past: ReportPastShabbat[] = [];
  for (const shabbat of pastOpts) {
    past.push(await pastShabbatBlock(input.synagogueId, input.minyanId, shabbat.iso, congregants));
  }

  return {
    report: {
      synagogueName: config.synagogueName,
      minyanName: config.minyanName || "",
      producedAtIso: today,
      producedHebrew: hebrewDateLabelForIso(today),
      upcoming,
      aliyahQueues,
      chazanQueue,
      animQueue,
      animRecent,
      past
    }
  };
}
