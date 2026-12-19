import { getSupabaseAdminClient } from "@/lib/supabase-server";
import {
  DEFAULT_SERVICE_DUTY_WALL_SETTINGS,
  EMPTY_SERVICE_DUTY_PREFS,
  isServiceDutyRoleKey,
  SERVICE_DUTY_ROLE_KEYS,
  type ServiceDutyPrefs,
  type ServiceDutyRoleKey,
  type ServiceDutyWallSettings
} from "@/lib/service-duty-roles";

export function missingServiceDutyTables(message: string) {
  return (
    /service_duty|congregant_service_prefs|minyan_service_duty/i.test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}

export type ServiceDutySlot = {
  roleKey: ServiceDutyRoleKey;
  congregantId: string | null;
  guestName: string;
  locked: boolean;
  notes: string;
};

export type ServiceDutyPlan = {
  id: string;
  synagogueId: string;
  minyanId: string;
  serviceDate: string;
  slots: ServiceDutySlot[];
};

export type ServiceDutyActual = {
  roleKey: ServiceDutyRoleKey;
  congregantId: string | null;
  guestName: string;
  parashaLabel: string;
  hebrewDateLabel: string;
  serviceDate: string;
};

type PrefsRow = {
  congregant_id: string;
  willing_chazan: boolean;
  willing_baal_koreh: boolean;
  willing_anim_zemirot: boolean;
};

type SettingsRow = {
  minyan_id: string;
  show_chazan_kabbalat: boolean;
  show_chazan_shacharit: boolean;
  show_chazan_musaf: boolean;
  show_baal_koreh: boolean;
  show_anim_zemirot: boolean;
  wall_name_style: string;
};

function prefsFromRow(row: PrefsRow | null | undefined): ServiceDutyPrefs {
  if (!row) return { ...EMPTY_SERVICE_DUTY_PREFS };
  return {
    willingChazan: Boolean(row.willing_chazan),
    willingBaalKoreh: Boolean(row.willing_baal_koreh),
    willingAnimZemirot: Boolean(row.willing_anim_zemirot)
  };
}

function settingsFromRow(row: SettingsRow | null | undefined): ServiceDutyWallSettings {
  if (!row) return { ...DEFAULT_SERVICE_DUTY_WALL_SETTINGS };
  const style = row.wall_name_style;
  return {
    showChazanKabbalat: row.show_chazan_kabbalat !== false,
    showChazanShacharit: row.show_chazan_shacharit !== false,
    showChazanMusaf: row.show_chazan_musaf !== false,
    showBaalKoreh: row.show_baal_koreh !== false,
    showAnimZemirot: row.show_anim_zemirot !== false,
    wallNameStyle: style === "full" || style === "first" ? style : "prayer"
  };
}

function emptySlots(): ServiceDutySlot[] {
  return SERVICE_DUTY_ROLE_KEYS.map((roleKey) => ({
    roleKey,
    congregantId: null,
    guestName: "",
    locked: false,
    notes: ""
  }));
}

export async function getCongregantServicePrefs(congregantIds: string[]) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { map: new Map<string, ServiceDutyPrefs>(), error: "missing_service_role_key" };
  if (!congregantIds.length) return { map: new Map<string, ServiceDutyPrefs>(), error: null as string | null };
  const res = await supabase.from("congregant_service_prefs").select("*").in("congregant_id", congregantIds);
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) {
      return { map: new Map<string, ServiceDutyPrefs>(), error: "missing_service_duty_tables" };
    }
    return { map: new Map<string, ServiceDutyPrefs>(), error: res.error.message };
  }
  const map = new Map<string, ServiceDutyPrefs>();
  for (const id of congregantIds) map.set(id, { ...EMPTY_SERVICE_DUTY_PREFS });
  for (const row of (res.data ?? []) as PrefsRow[]) {
    map.set(row.congregant_id, prefsFromRow(row));
  }
  return { map, error: null as string | null };
}

export async function upsertCongregantServicePrefs(
  congregantId: string,
  patch: Partial<ServiceDutyPrefs>
) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { prefs: null as ServiceDutyPrefs | null, error: "missing_service_role_key" };
  const existing = await getCongregantServicePrefs([congregantId]);
  if (existing.error && existing.error !== "missing_service_duty_tables") {
    return { prefs: null, error: existing.error };
  }
  const base = existing.map.get(congregantId) ?? { ...EMPTY_SERVICE_DUTY_PREFS };
  const next: ServiceDutyPrefs = {
    willingChazan: patch.willingChazan ?? base.willingChazan,
    willingBaalKoreh: patch.willingBaalKoreh ?? base.willingBaalKoreh,
    willingAnimZemirot: patch.willingAnimZemirot ?? base.willingAnimZemirot
  };
  const res = await supabase.from("congregant_service_prefs").upsert(
    {
      congregant_id: congregantId,
      willing_chazan: next.willingChazan,
      willing_baal_koreh: next.willingBaalKoreh,
      willing_anim_zemirot: next.willingAnimZemirot,
      updated_at: new Date().toISOString()
    },
    { onConflict: "congregant_id" }
  );
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { prefs: null, error: "missing_service_duty_tables" };
    return { prefs: null, error: res.error.message };
  }
  return { prefs: next, error: null as string | null };
}

export async function bulkUpsertCongregantServicePrefs(
  congregantIds: string[],
  patch: Partial<ServiceDutyPrefs>
) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { updated: 0, error: "missing_service_role_key" };
  if (!congregantIds.length) return { updated: 0, error: null as string | null };
  const rows = congregantIds.map((id) => ({
    congregant_id: id,
    willing_chazan: patch.willingChazan ?? false,
    willing_baal_koreh: patch.willingBaalKoreh ?? false,
    willing_anim_zemirot: patch.willingAnimZemirot ?? false,
    updated_at: new Date().toISOString()
  }));
  // אם רק חלק מהשדות ב־patch — צריך merge. כאן לסימון המוני מעבירים ערך מפורש לשדה אחד:
  if (
    patch.willingChazan === undefined ||
    patch.willingBaalKoreh === undefined ||
    patch.willingAnimZemirot === undefined
  ) {
    const existing = await getCongregantServicePrefs(congregantIds);
    if (existing.error) return { updated: 0, error: existing.error };
    for (const row of rows) {
      const prev = existing.map.get(row.congregant_id) ?? EMPTY_SERVICE_DUTY_PREFS;
      if (patch.willingChazan === undefined) row.willing_chazan = prev.willingChazan;
      if (patch.willingBaalKoreh === undefined) row.willing_baal_koreh = prev.willingBaalKoreh;
      if (patch.willingAnimZemirot === undefined) row.willing_anim_zemirot = prev.willingAnimZemirot;
    }
  }
  const res = await supabase.from("congregant_service_prefs").upsert(rows, { onConflict: "congregant_id" });
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { updated: 0, error: "missing_service_duty_tables" };
    return { updated: 0, error: res.error.message };
  }
  return { updated: congregantIds.length, error: null as string | null };
}

export async function getServiceDutySettings(minyanId: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { settings: null as ServiceDutyWallSettings | null, error: "missing_service_role_key" };
  const res = await supabase.from("minyan_service_duty_settings").select("*").eq("minyan_id", minyanId).maybeSingle();
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) {
      return { settings: { ...DEFAULT_SERVICE_DUTY_WALL_SETTINGS }, error: "missing_service_duty_tables" };
    }
    return { settings: null, error: res.error.message };
  }
  return { settings: settingsFromRow(res.data as SettingsRow | null), error: null as string | null };
}

export async function upsertServiceDutySettings(minyanId: string, settings: ServiceDutyWallSettings) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { settings: null as ServiceDutyWallSettings | null, error: "missing_service_role_key" };
  const res = await supabase
    .from("minyan_service_duty_settings")
    .upsert(
      {
        minyan_id: minyanId,
        show_chazan_kabbalat: settings.showChazanKabbalat,
        show_chazan_shacharit: settings.showChazanShacharit,
        show_chazan_musaf: settings.showChazanMusaf,
        show_baal_koreh: settings.showBaalKoreh,
        show_anim_zemirot: settings.showAnimZemirot,
        wall_name_style: settings.wallNameStyle,
        updated_at: new Date().toISOString()
      },
      { onConflict: "minyan_id" }
    )
    .select("*")
    .single();
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { settings: null, error: "missing_service_duty_tables" };
    return { settings: null, error: res.error.message };
  }
  return { settings: settingsFromRow(res.data as SettingsRow), error: null as string | null };
}

export async function getServiceDutyPlan(synagogueId: string, minyanId: string, serviceDate: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { plan: null as ServiceDutyPlan | null, error: "missing_service_role_key" };
  const planRes = await supabase
    .from("service_duty_plans")
    .select("id, synagogue_id, minyan_id, service_date")
    .eq("minyan_id", minyanId)
    .eq("service_date", serviceDate)
    .maybeSingle();
  if (planRes.error) {
    if (missingServiceDutyTables(planRes.error.message)) return { plan: null, error: "missing_service_duty_tables" };
    return { plan: null, error: planRes.error.message };
  }
  if (!planRes.data) {
    return {
      plan: {
        id: "",
        synagogueId,
        minyanId,
        serviceDate,
        slots: emptySlots()
      } satisfies ServiceDutyPlan,
      error: null as string | null
    };
  }
  const slotsRes = await supabase
    .from("service_duty_plan_slots")
    .select("role_key, congregant_id, guest_name, locked, notes")
    .eq("plan_id", planRes.data.id);
  if (slotsRes.error) return { plan: null, error: slotsRes.error.message };
  const byRole = new Map<ServiceDutyRoleKey, ServiceDutySlot>();
  for (const row of slotsRes.data ?? []) {
    const key = String((row as { role_key: string }).role_key);
    if (!isServiceDutyRoleKey(key)) continue;
    byRole.set(key, {
      roleKey: key,
      congregantId: (row as { congregant_id: string | null }).congregant_id,
      guestName: String((row as { guest_name?: string }).guest_name ?? ""),
      locked: Boolean((row as { locked?: boolean }).locked),
      notes: String((row as { notes?: string }).notes ?? "")
    });
  }
  return {
    plan: {
      id: planRes.data.id as string,
      synagogueId: planRes.data.synagogue_id as string,
      minyanId: planRes.data.minyan_id as string,
      serviceDate: planRes.data.service_date as string,
      slots: SERVICE_DUTY_ROLE_KEYS.map(
        (roleKey) =>
          byRole.get(roleKey) ?? {
            roleKey,
            congregantId: null,
            guestName: "",
            locked: false,
            notes: ""
          }
      )
    },
    error: null as string | null
  };
}

export async function saveServiceDutyPlan(input: {
  synagogueId: string;
  minyanId: string;
  serviceDate: string;
  slots: ServiceDutySlot[];
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { plan: null as ServiceDutyPlan | null, error: "missing_service_role_key" };

  const upsertPlan = await supabase
    .from("service_duty_plans")
    .upsert(
      {
        synagogue_id: input.synagogueId,
        minyan_id: input.minyanId,
        service_date: input.serviceDate,
        updated_at: new Date().toISOString()
      },
      { onConflict: "minyan_id,service_date" }
    )
    .select("id, synagogue_id, minyan_id, service_date")
    .single();
  if (upsertPlan.error || !upsertPlan.data) {
    if (upsertPlan.error && missingServiceDutyTables(upsertPlan.error.message)) {
      return { plan: null, error: "missing_service_duty_tables" };
    }
    return { plan: null, error: upsertPlan.error?.message ?? "save_failed" };
  }
  const planId = upsertPlan.data.id as string;
  await supabase.from("service_duty_plan_slots").delete().eq("plan_id", planId);
  const rows = input.slots
    .filter((s) => isServiceDutyRoleKey(s.roleKey))
    .map((s) => ({
      plan_id: planId,
      role_key: s.roleKey,
      congregant_id: s.congregantId,
      guest_name: (s.guestName || "").trim().slice(0, 120),
      locked: Boolean(s.locked),
      notes: (s.notes || "").trim().slice(0, 500)
    }));
  if (rows.length) {
    const ins = await supabase.from("service_duty_plan_slots").insert(rows);
    if (ins.error) return { plan: null, error: ins.error.message };
  }
  return getServiceDutyPlan(input.synagogueId, input.minyanId, input.serviceDate);
}

export async function listServiceDutyActuals(
  minyanId: string,
  opts?: { roleKey?: ServiceDutyRoleKey; sinceIso?: string; limit?: number }
) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { rows: [] as ServiceDutyActual[], error: "missing_service_role_key" };
  let q = supabase
    .from("service_duty_actuals")
    .select("role_key, congregant_id, guest_name, parasha_label, hebrew_date_label, service_date")
    .eq("minyan_id", minyanId)
    .order("service_date", { ascending: false });
  if (opts?.roleKey) q = q.eq("role_key", opts.roleKey);
  if (opts?.sinceIso) q = q.gte("service_date", opts.sinceIso);
  if (opts?.limit) q = q.limit(opts.limit);
  const res = await q;
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { rows: [], error: "missing_service_duty_tables" };
    return { rows: [], error: res.error.message };
  }
  const rows: ServiceDutyActual[] = [];
  for (const row of res.data ?? []) {
    const key = String((row as { role_key: string }).role_key);
    if (!isServiceDutyRoleKey(key)) continue;
    rows.push({
      roleKey: key,
      congregantId: (row as { congregant_id: string | null }).congregant_id,
      guestName: String((row as { guest_name?: string }).guest_name ?? ""),
      parashaLabel: String((row as { parasha_label?: string }).parasha_label ?? ""),
      hebrewDateLabel: String((row as { hebrew_date_label?: string }).hebrew_date_label ?? ""),
      serviceDate: String((row as { service_date: string }).service_date)
    });
  }
  return { rows, error: null as string | null };
}

export async function getServiceDutyActualsForDate(minyanId: string, serviceDate: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { rows: [] as ServiceDutyActual[], error: "missing_service_role_key" };
  const res = await supabase
    .from("service_duty_actuals")
    .select("role_key, congregant_id, guest_name, parasha_label, hebrew_date_label, service_date")
    .eq("minyan_id", minyanId)
    .eq("service_date", serviceDate);
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { rows: [], error: "missing_service_duty_tables" };
    return { rows: [], error: res.error.message };
  }
  const rows: ServiceDutyActual[] = [];
  for (const row of res.data ?? []) {
    const key = String((row as { role_key: string }).role_key);
    if (!isServiceDutyRoleKey(key)) continue;
    rows.push({
      roleKey: key,
      congregantId: (row as { congregant_id: string | null }).congregant_id,
      guestName: String((row as { guest_name?: string }).guest_name ?? ""),
      parashaLabel: String((row as { parasha_label?: string }).parasha_label ?? ""),
      hebrewDateLabel: String((row as { hebrew_date_label?: string }).hebrew_date_label ?? ""),
      serviceDate: String((row as { service_date: string }).service_date)
    });
  }
  return { rows, error: null as string | null };
}

export async function saveServiceDutyActuals(input: {
  synagogueId: string;
  minyanId: string;
  serviceDate: string;
  parashaLabel: string;
  hebrewDateLabel: string;
  slots: Array<{ roleKey: ServiceDutyRoleKey; congregantId: string | null; guestName: string }>;
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { ok: false, error: "missing_service_role_key" };
  const rows = input.slots.map((s) => ({
    synagogue_id: input.synagogueId,
    minyan_id: input.minyanId,
    service_date: input.serviceDate,
    role_key: s.roleKey,
    congregant_id: s.congregantId,
    guest_name: (s.guestName || "").trim().slice(0, 120),
    parasha_label: input.parashaLabel.slice(0, 160),
    hebrew_date_label: input.hebrewDateLabel.slice(0, 120),
    updated_at: new Date().toISOString()
  }));
  const res = await supabase.from("service_duty_actuals").upsert(rows, {
    onConflict: "minyan_id,service_date,role_key"
  });
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { ok: false, error: "missing_service_duty_tables" };
    return { ok: false, error: res.error.message };
  }
  return { ok: true, error: null as string | null };
}

export async function getServiceDutyMessageTemplate(synagogueId: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { template: null as string | null, error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogues")
    .select("service_duty_message_template")
    .eq("id", synagogueId)
    .maybeSingle();
  if (res.error) {
    if (/service_duty_message_template/i.test(res.error.message)) {
      return { template: null, error: "missing_service_duty_tables" };
    }
    return { template: null, error: res.error.message };
  }
  const t = (res.data as { service_duty_message_template?: string | null } | null)?.service_duty_message_template;
  return { template: typeof t === "string" ? t : null, error: null as string | null };
}

export async function saveServiceDutyMessageTemplate(synagogueId: string, template: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { ok: false, error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogues")
    .update({ service_duty_message_template: template.slice(0, 600) })
    .eq("id", synagogueId);
  if (res.error) {
    if (/service_duty_message_template/i.test(res.error.message)) {
      return { ok: false, error: "missing_service_duty_tables" };
    }
    return { ok: false, error: res.error.message };
  }
  return { ok: true, error: null as string | null };
}

export async function logServiceDutyMessage(input: {
  synagogueId: string;
  minyanId: string;
  serviceDate: string;
  roleKey: ServiceDutyRoleKey;
  congregantId: string | null;
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { ok: false, error: "missing_service_role_key" };
  const res = await supabase.from("service_duty_message_log").insert({
    synagogue_id: input.synagogueId,
    minyan_id: input.minyanId,
    service_date: input.serviceDate,
    role_key: input.roleKey,
    congregant_id: input.congregantId
  });
  if (res.error) {
    if (missingServiceDutyTables(res.error.message)) return { ok: false, error: "missing_service_duty_tables" };
    return { ok: false, error: res.error.message };
  }
  return { ok: true, error: null as string | null };
}
