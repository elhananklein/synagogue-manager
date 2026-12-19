import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { UNNAMED_MINYAN_PLACEHOLDER } from "@/lib/minyan-flags";

const DEFAULT_SCREENS = [
  { screen_key: "main", sort_order: 1, duration_seconds: 20, enabled: true },
  { screen_key: "clock", sort_order: 2, duration_seconds: 15, enabled: true },
  { screen_key: "halacha", sort_order: 3, duration_seconds: 18, enabled: true },
  { screen_key: "memorial", sort_order: 4, duration_seconds: 20, enabled: true }
] as const;

/** מוודא שלבית הכנסת יש לפחות מניין אחד (פנימי אם חסר). */
export async function ensureDefaultMinyan(synagogueId: string): Promise<{
  minyanId: string | null;
  created: boolean;
  error: string | null;
}> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { minyanId: null, created: false, error: "missing_service_role_key" };

  const existing = await supabase
    .from("minyanim")
    .select("id")
    .eq("synagogue_id", synagogueId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (existing.error && !/is_unnamed|is_hub/i.test(existing.error.message)) {
    return { minyanId: null, created: false, error: existing.error.message };
  }
  if (existing.data?.id) return { minyanId: String(existing.data.id), created: false, error: null };

  const insertPayload: Record<string, unknown> = {
    synagogue_id: synagogueId,
    name: UNNAMED_MINYAN_PLACEHOLDER,
    display_style: "classic",
    display_palette: "inkIvory",
    display_font: "heebo",
    is_active: true,
    is_unnamed: true,
    is_hub: false
  };

  let created = await supabase.from("minyanim").insert(insertPayload).select("id").single();
  if (created.error && /is_unnamed|is_hub/i.test(created.error.message)) {
    delete insertPayload.is_unnamed;
    delete insertPayload.is_hub;
    insertPayload.name = "מניין";
    created = await supabase.from("minyanim").insert(insertPayload).select("id").single();
  }
  if (created.error || !created.data) {
    return { minyanId: null, created: false, error: created.error?.message ?? "minyan_create_failed" };
  }

  const minyanId = String(created.data.id);
  await supabase.from("minyan_display_screens").insert(
    DEFAULT_SCREENS.map((row) => ({ ...row, minyan_id: minyanId }))
  );
  return { minyanId, created: true, error: null };
}

/**
 * «הוספת מניין» כשיש רק מניין פנימי בלי שם → נותנים שם (לא יוצרים שורה חדשה).
 * אחרת → יוצרים מניין חדש.
 */
export async function createOrRevealMinyan(
  synagogueId: string,
  name: string
): Promise<{ minyanId: string | null; revealed: boolean; error: string | null }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { minyanId: null, revealed: false, error: "missing_service_role_key" };
  const label = name.trim() || "מניין חדש";

  await ensureDefaultMinyan(synagogueId);

  const list = await supabase
    .from("minyanim")
    .select("id, name, is_unnamed")
    .eq("synagogue_id", synagogueId)
    .order("created_at", { ascending: true });
  if (list.error) return { minyanId: null, revealed: false, error: list.error.message };

  const rows = (list.data ?? []) as Array<{ id: string; name: string; is_unnamed?: boolean }>;
  const onlyUnnamed =
    rows.length === 1 && (rows[0]!.is_unnamed === true || !String(rows[0]!.name ?? "").trim());

  if (onlyUnnamed) {
    const id = String(rows[0]!.id);
    const upd = await supabase
      .from("minyanim")
      .update({ name: label, is_unnamed: false, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("synagogue_id", synagogueId);
    if (upd.error && /is_unnamed/i.test(upd.error.message)) {
      const fallback = await supabase
        .from("minyanim")
        .update({ name: label, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("synagogue_id", synagogueId);
      if (fallback.error) return { minyanId: null, revealed: false, error: fallback.error.message };
    } else if (upd.error) {
      return { minyanId: null, revealed: false, error: upd.error.message };
    }
    return { minyanId: id, revealed: true, error: null };
  }

  const created = await supabase
    .from("minyanim")
    .insert({
      synagogue_id: synagogueId,
      name: label,
      display_style: "classic",
      display_palette: "inkIvory",
      display_font: "heebo",
      is_active: true,
      is_unnamed: false,
      is_hub: false
    })
    .select("id")
    .single();
  if (created.error || !created.data) {
    return { minyanId: null, revealed: false, error: created.error?.message ?? "minyan_create_failed" };
  }
  const minyanId = String(created.data.id);
  await supabase.from("minyan_display_screens").insert(
    DEFAULT_SCREENS.map((row) => ({ ...row, minyan_id: minyanId }))
  );
  return { minyanId, revealed: false, error: null };
}
