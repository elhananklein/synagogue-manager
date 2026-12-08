import { getSupabaseAdminClient } from "@/lib/supabase-server";
import {
  MEMORIAL_OCCUPYING_STATUSES,
  type MemorialDeathDate,
  type MemorialRecord,
  type MemorialSettings,
  type MemorialStatus
} from "@/lib/memorial-types";

type SettingsRow = {
  synagogue_id: string;
  price_per_cell_per_day: number | string;
  enabled: boolean;
  updated_at: string;
};

type MemorialRow = {
  id: string;
  synagogue_id: string;
  status: string;
  display_from: string;
  display_until: string;
  honoree_names: string;
  epithet: string | null;
  death_dates: MemorialDeathDate[] | null;
  cell_indexes: number[] | null;
  cell_count: number;
  days_count: number;
  unit_price: number | string;
  total_price: number | string;
  inscription_prefix: string;
  template_key: string | null;
  requester_name: string;
  requester_phone: string;
  requester_email: string;
  notes: string;
  created_at: string;
  approved_at: string | null;
  activated_at: string | null;
  approved_by: string | null;
};

export function missingMemorialTables(message: string) {
  return (
    /synagogue_memorial/i.test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}

function num(v: number | string | null | undefined) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function rowToMemorial(row: MemorialRow): MemorialRecord {
  return {
    id: row.id,
    synagogueId: row.synagogue_id,
    status: row.status as MemorialStatus,
    displayFrom: row.display_from,
    displayUntil: row.display_until,
    honoreeNames: row.honoree_names ?? "",
    epithet: (row.epithet ?? "").trim(),
    deathDates: Array.isArray(row.death_dates) ? row.death_dates : [],
    cellIndexes: Array.isArray(row.cell_indexes) ? row.cell_indexes : [],
    cellCount: Number(row.cell_count) || 0,
    daysCount: Number(row.days_count) || 0,
    unitPrice: num(row.unit_price),
    totalPrice: num(row.total_price),
    inscriptionPrefix: row.inscription_prefix || "לע״נ",
    templateKey: row.template_key,
    requesterName: row.requester_name ?? "",
    requesterPhone: row.requester_phone ?? "",
    requesterEmail: row.requester_email ?? "",
    notes: row.notes ?? "",
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    activatedAt: row.activated_at,
    approvedBy: row.approved_by
  };
}

function rowToSettings(row: SettingsRow): MemorialSettings {
  return {
    synagogueId: row.synagogue_id,
    pricePerCellPerDay: num(row.price_per_cell_per_day),
    enabled: Boolean(row.enabled),
    updatedAt: row.updated_at
  };
}

export async function getMemorialSettings(synagogueId: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as MemorialSettings | null, error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogue_memorial_settings")
    .select("*")
    .eq("synagogue_id", synagogueId)
    .maybeSingle();
  if (res.error) {
    if (missingMemorialTables(res.error.message)) return { row: null, error: "missing_memorial_tables" };
    return { row: null, error: res.error.message };
  }
  if (!res.data) {
    return {
      row: {
        synagogueId,
        pricePerCellPerDay: 0,
        enabled: true,
        updatedAt: new Date().toISOString()
      } satisfies MemorialSettings,
      error: null as string | null
    };
  }
  return { row: rowToSettings(res.data as SettingsRow), error: null as string | null };
}

export async function upsertMemorialSettings(input: {
  synagogueId: string;
  pricePerCellPerDay: number;
  enabled: boolean;
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as MemorialSettings | null, error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogue_memorial_settings")
    .upsert(
      {
        synagogue_id: input.synagogueId,
        price_per_cell_per_day: input.pricePerCellPerDay,
        enabled: input.enabled,
        updated_at: new Date().toISOString()
      },
      { onConflict: "synagogue_id" }
    )
    .select("*")
    .single();
  if (res.error) {
    if (missingMemorialTables(res.error.message)) return { row: null, error: "missing_memorial_tables" };
    return { row: null, error: res.error.message };
  }
  return { row: rowToSettings(res.data as SettingsRow) };
}

export async function listMemorials(synagogueId: string, opts?: { statuses?: MemorialStatus[]; limit?: number }) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { rows: [] as MemorialRecord[], error: "missing_service_role_key" };
  let query = supabase
    .from("synagogue_memorials")
    .select("*")
    .eq("synagogue_id", synagogueId)
    .order("created_at", { ascending: false });
  if (opts?.statuses?.length) query = query.in("status", opts.statuses);
  if (opts?.limit) query = query.limit(opts.limit);
  const res = await query;
  if (res.error) {
    if (missingMemorialTables(res.error.message)) return { rows: [], error: "missing_memorial_tables" };
    return { rows: [], error: res.error.message };
  }
  return { rows: ((res.data ?? []) as MemorialRow[]).map(rowToMemorial) };
}

export async function getMemorial(synagogueId: string, id: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as MemorialRecord | null, error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogue_memorials")
    .select("*")
    .eq("synagogue_id", synagogueId)
    .eq("id", id)
    .maybeSingle();
  if (res.error) {
    if (missingMemorialTables(res.error.message)) return { row: null, error: "missing_memorial_tables" };
    return { row: null, error: res.error.message };
  }
  if (!res.data) return { row: null, error: "not_found" };
  return { row: rowToMemorial(res.data as MemorialRow) };
}

export async function listActiveMemorialsForDate(synagogueId: string, isoDate: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { rows: [] as MemorialRecord[], error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogue_memorials")
    .select("*")
    .eq("synagogue_id", synagogueId)
    .eq("status", "active")
    .lte("display_from", isoDate)
    .gte("display_until", isoDate)
    .order("created_at", { ascending: true });
  if (res.error) {
    if (missingMemorialTables(res.error.message)) return { rows: [], error: "missing_memorial_tables" };
    return { rows: [], error: res.error.message };
  }
  return { rows: ((res.data ?? []) as MemorialRow[]).map(rowToMemorial) };
}

/** תאים תפוסים בטווח (חפיפת תאריכים) */
export async function listOccupiedCells(synagogueId: string, from: string, until: string, excludeId?: string) {
  const occupying = await listMemorials(synagogueId, { statuses: MEMORIAL_OCCUPYING_STATUSES, limit: 500 });
  if (occupying.error) return { cells: [] as number[], error: occupying.error };

  const fromT = Date.parse(`${from}T12:00:00Z`);
  const untilT = Date.parse(`${until}T12:00:00Z`);
  const occupied = new Set<number>();

  for (const m of occupying.rows) {
    if (excludeId && m.id === excludeId) continue;
    const a = Date.parse(`${m.displayFrom}T12:00:00Z`);
    const b = Date.parse(`${m.displayUntil}T12:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(fromT) || !Number.isFinite(untilT)) continue;
    if (a <= untilT && b >= fromT) {
      for (const i of m.cellIndexes) occupied.add(i);
    }
  }
  return { cells: Array.from(occupied).sort((x, y) => x - y), error: null as string | null };
}

export async function createMemorial(input: {
  synagogueId: string;
  displayFrom: string;
  displayUntil: string;
  honoreeNames: string;
  epithet: string;
  deathDates: MemorialDeathDate[];
  cellIndexes: number[];
  cellCount: number;
  daysCount: number;
  unitPrice: number;
  totalPrice: number;
  inscriptionPrefix: string;
  templateKey: string | null;
  requesterName: string;
  requesterPhone: string;
  requesterEmail: string;
  notes: string;
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as MemorialRecord | null, error: "missing_service_role_key" };
  const res = await supabase
    .from("synagogue_memorials")
    .insert({
      synagogue_id: input.synagogueId,
      status: "pending",
      display_from: input.displayFrom,
      display_until: input.displayUntil,
      honoree_names: input.honoreeNames,
      epithet: input.epithet,
      death_dates: input.deathDates,
      cell_indexes: input.cellIndexes,
      cell_count: input.cellCount,
      days_count: input.daysCount,
      unit_price: input.unitPrice,
      total_price: input.totalPrice,
      inscription_prefix: input.inscriptionPrefix,
      template_key: input.templateKey,
      requester_name: input.requesterName,
      requester_phone: input.requesterPhone,
      requester_email: input.requesterEmail,
      notes: input.notes
    })
    .select("*")
    .single();
  if (res.error) {
    if (missingMemorialTables(res.error.message)) return { row: null, error: "missing_memorial_tables" };
    return { row: null, error: res.error.message };
  }
  return { row: rowToMemorial(res.data as MemorialRow) };
}

export async function updateMemorialStatus(
  synagogueId: string,
  id: string,
  status: MemorialStatus,
  meta?: { approvedBy?: string | null }
) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as MemorialRecord | null, error: "missing_service_role_key" };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status };
  if (status === "awaiting_payment") {
    patch.approved_at = now;
    if (meta?.approvedBy !== undefined) patch.approved_by = meta.approvedBy;
  }
  if (status === "active") {
    patch.activated_at = now;
    if (meta?.approvedBy !== undefined) patch.approved_by = meta.approvedBy;
  }
  if (status === "pending") {
    patch.approved_at = null;
    patch.activated_at = null;
  }
  if (status === "awaiting_payment") {
    patch.activated_at = null;
  }

  const res = await supabase
    .from("synagogue_memorials")
    .update(patch)
    .eq("synagogue_id", synagogueId)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (res.error) return { row: null, error: res.error.message };
  if (!res.data) return { row: null, error: "not_found" };
  return { row: rowToMemorial(res.data as MemorialRow) };
}

/** ביטול pending ישנים ו־awaiting_payment ישנים מאוד */
export async function expireStaleMemorials(synagogueId: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { expired: 0, error: "missing_service_role_key" };

  const pendingCutoff = new Date(Date.now() - 14 * 86400000).toISOString();
  const payCutoff = new Date(Date.now() - 30 * 86400000).toISOString();

  const a = await supabase
    .from("synagogue_memorials")
    .update({ status: "cancelled" })
    .eq("synagogue_id", synagogueId)
    .eq("status", "pending")
    .lt("created_at", pendingCutoff)
    .select("id");

  const b = await supabase
    .from("synagogue_memorials")
    .update({ status: "cancelled" })
    .eq("synagogue_id", synagogueId)
    .eq("status", "awaiting_payment")
    .lt("created_at", payCutoff)
    .select("id");

  if (a.error && missingMemorialTables(a.error.message)) return { expired: 0, error: "missing_memorial_tables" };
  if (a.error) return { expired: 0, error: a.error.message };
  if (b.error) return { expired: 0, error: b.error.message };

  return { expired: (a.data?.length ?? 0) + (b.data?.length ?? 0), error: null as string | null };
}
