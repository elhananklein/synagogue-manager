import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { missingAdminPushTables } from "@/lib/admin-push-db";
import type { SystemAnnouncementRecord, SystemAnnouncementStatus } from "@/lib/admin-push-types";

type Row = {
  id: string;
  title: string;
  summary: string;
  body: string;
  action_items: string;
  status: string;
  published_at: string | null;
  created_by: string | null;
  push_success_count: number;
  push_fail_count: number;
  source_hash?: string | null;
  created_at: string;
  updated_at: string;
};

function rowToAnnouncement(row: Row): SystemAnnouncementRecord {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary ?? "",
    body: row.body ?? "",
    actionItems: row.action_items ?? "",
    status: row.status as SystemAnnouncementStatus,
    publishedAt: row.published_at,
    createdBy: row.created_by,
    pushSuccessCount: Number(row.push_success_count) || 0,
    pushFailCount: Number(row.push_fail_count) || 0,
    sourceHash: row.source_hash ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function listSystemAnnouncements(opts?: { publishedOnly?: boolean; limit?: number }) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { rows: [] as SystemAnnouncementRecord[], error: "missing_service_role_key" };
  let query = supabase.from("system_announcements").select("*");
  if (opts?.publishedOnly) {
    query = query.eq("status", "published").order("published_at", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }
  if (opts?.limit) query = query.limit(opts.limit);
  const res = await query;
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { rows: [], error: "missing_admin_push_tables" };
    return { rows: [], error: res.error.message };
  }
  return { rows: ((res.data ?? []) as Row[]).map(rowToAnnouncement) };
}

export async function getSystemAnnouncement(id: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as SystemAnnouncementRecord | null, error: "missing_service_role_key" };
  const res = await supabase.from("system_announcements").select("*").eq("id", id).maybeSingle();
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { row: null, error: "missing_admin_push_tables" };
    return { row: null, error: res.error.message };
  }
  if (!res.data) return { row: null, error: "not_found" };
  return { row: rowToAnnouncement(res.data as Row) };
}

export async function createSystemAnnouncement(input: {
  title: string;
  summary: string;
  body: string;
  actionItems: string;
  createdBy: string | null;
  sourceHash?: string | null;
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as SystemAnnouncementRecord | null, error: "missing_service_role_key" };
  const now = new Date().toISOString();
  const res = await supabase
    .from("system_announcements")
    .insert({
      title: input.title,
      summary: input.summary,
      body: input.body,
      action_items: input.actionItems,
      status: "draft",
      created_by: input.createdBy,
      source_hash: input.sourceHash ?? null,
      updated_at: now
    })
    .select("*")
    .single();
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { row: null, error: "missing_admin_push_tables" };
    return { row: null, error: res.error.message };
  }
  return { row: rowToAnnouncement(res.data as Row) };
}

export async function updateSystemAnnouncement(
  id: string,
  input: { title: string; summary: string; body: string; actionItems: string; sourceHash?: string | null }
) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as SystemAnnouncementRecord | null, error: "missing_service_role_key" };
  const patch: Record<string, unknown> = {
    title: input.title,
    summary: input.summary,
    body: input.body,
    action_items: input.actionItems,
    updated_at: new Date().toISOString()
  };
  if (input.sourceHash !== undefined) patch.source_hash = input.sourceHash;
  const res = await supabase.from("system_announcements").update(patch).eq("id", id).select("*").maybeSingle();
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { row: null, error: "missing_admin_push_tables" };
    return { row: null, error: res.error.message };
  }
  if (!res.data) return { row: null, error: "not_found" };
  return { row: rowToAnnouncement(res.data as Row) };
}

export async function findAnnouncementBySourceHash(sourceHash: string) {
  if (!sourceHash) return { row: null as SystemAnnouncementRecord | null, error: null as string | null };
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null, error: "missing_service_role_key" };
  const res = await supabase
    .from("system_announcements")
    .select("*")
    .eq("source_hash", sourceHash)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (res.error) {
    // עמודה חסרה אצל מי שעדיין לא הריץ את מיגרציית source_hash
    if (/source_hash/i.test(res.error.message)) return { row: null, error: null };
    if (missingAdminPushTables(res.error.message)) return { row: null, error: "missing_admin_push_tables" };
    return { row: null, error: res.error.message };
  }
  if (!res.data) return { row: null, error: null };
  return { row: rowToAnnouncement(res.data as Row), error: null };
}

export async function markSystemAnnouncementPublished(
  id: string,
  result: { successCount: number; failCount: number; sourceHash?: string | null }
) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as SystemAnnouncementRecord | null, error: "missing_service_role_key" };
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: "published",
    published_at: now,
    updated_at: now,
    push_success_count: result.successCount,
    push_fail_count: result.failCount
  };
  if (result.sourceHash !== undefined) patch.source_hash = result.sourceHash;
  const res = await supabase.from("system_announcements").update(patch).eq("id", id).select("*").maybeSingle();
  if (res.error) return { row: null, error: res.error.message };
  if (!res.data) return { row: null, error: "not_found" };
  return { row: rowToAnnouncement(res.data as Row) };
}
