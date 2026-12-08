import { getSupabaseAdminClient } from "@/lib/supabase-server";
import type { AdminPushSubscriptionRecord } from "@/lib/admin-push-types";

type SubRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
};

function rowToSub(row: SubRow): AdminPushSubscriptionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at
  };
}

export function missingAdminPushTables(message: string) {
  return (
    /admin_push_subscriptions|system_announcements/i.test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}

export async function upsertAdminPushSubscription(input: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { row: null as AdminPushSubscriptionRecord | null, error: "missing_service_role_key" };
  const now = new Date().toISOString();
  const res = await supabase
    .from("admin_push_subscriptions")
    .upsert(
      {
        user_id: input.userId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        user_agent: input.userAgent,
        last_seen_at: now
      },
      { onConflict: "endpoint" }
    )
    .select("*")
    .single();
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { row: null, error: "missing_admin_push_tables" };
    return { row: null, error: res.error.message };
  }
  return { row: rowToSub(res.data as SubRow) };
}

export async function deleteAdminPushSubscriptionByEndpoint(endpoint: string, userId?: string) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { error: "missing_service_role_key" };
  let query = supabase.from("admin_push_subscriptions").delete().eq("endpoint", endpoint);
  if (userId) query = query.eq("user_id", userId);
  const res = await query;
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { error: "missing_admin_push_tables" };
    return { error: res.error.message };
  }
  return {};
}

export async function listAdminPushSubscriptions() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { rows: [] as AdminPushSubscriptionRecord[], error: "missing_service_role_key" };
  const res = await supabase.from("admin_push_subscriptions").select("*");
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { rows: [], error: "missing_admin_push_tables" };
    return { rows: [], error: res.error.message };
  }
  return { rows: ((res.data ?? []) as SubRow[]).map(rowToSub) };
}

export async function countAdminPushSubscriptions() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { count: 0, error: "missing_service_role_key" };
  const res = await supabase.from("admin_push_subscriptions").select("id", { count: "exact", head: true });
  if (res.error) {
    if (missingAdminPushTables(res.error.message)) return { count: 0, error: "missing_admin_push_tables" };
    return { count: 0, error: res.error.message };
  }
  return { count: res.count ?? 0 };
}

export async function deleteDeadAdminPushSubscription(endpoint: string) {
  return deleteAdminPushSubscriptionByEndpoint(endpoint);
}
