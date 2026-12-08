import { NextResponse } from "next/server";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import {
  getMemorial,
  getMemorialSettings,
  listMemorials,
  updateMemorialStatus,
  upsertMemorialSettings
} from "@/lib/memorial-db";
import type { MemorialStatus } from "@/lib/memorial-types";
import { parseSynagogueId } from "@/lib/synagogue-id";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ synagogueId: string }> }
) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });

  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const [list, settings] = await Promise.all([
    listMemorials(synagogueId, { limit: 200 }),
    getMemorialSettings(synagogueId)
  ]);
  if (list.error) return NextResponse.json({ ok: false, error: list.error }, { status: 500 });
  if (settings.error) return NextResponse.json({ ok: false, error: settings.error }, { status: 500 });

  let donationUrl = "";
  const admin = getSupabaseAdminClient();
  if (admin) {
    const syn = await admin.from("synagogues").select("donation_url").eq("id", synagogueId).maybeSingle();
    donationUrl =
      syn.data && typeof (syn.data as { donation_url?: string }).donation_url === "string"
        ? String((syn.data as { donation_url?: string }).donation_url).trim()
        : "";
  }

  return NextResponse.json({
    ok: true,
    data: {
      memorials: list.rows,
      settings: settings.row,
      donationUrl
    }
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ synagogueId: string }> }
) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });

  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const body = (await request.json()) as {
    action?: string;
    memorialId?: string;
    pricePerCellPerDay?: number;
    enabled?: boolean;
  };

  if (body.action === "settings") {
    const price = Number(body.pricePerCellPerDay);
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ ok: false, error: "invalid_price" }, { status: 400 });
    }
    const saved = await upsertMemorialSettings({
      synagogueId,
      pricePerCellPerDay: Math.round(price * 100) / 100,
      enabled: body.enabled !== false
    });
    if (saved.error || !saved.row) {
      return NextResponse.json({ ok: false, error: saved.error ?? "save_failed" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, data: saved.row });
  }

  const memorialId = String(body.memorialId ?? "").trim();
  if (!memorialId) return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400 });

  const existing = await getMemorial(synagogueId, memorialId);
  if (!existing.row) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });

  const action = String(body.action ?? "");
  let nextStatus: MemorialStatus | null = null;

  if (action === "approve") {
    nextStatus = "awaiting_payment";
  } else if (action === "mark_paid") {
    nextStatus = "active";
  } else if (action === "unmark_paid") {
    nextStatus = "awaiting_payment";
  } else if (action === "revoke_approval") {
    nextStatus = "pending";
  } else if (action === "reject") {
    nextStatus = "rejected";
  } else if (action === "delete") {
    nextStatus = "cancelled";
  } else {
    return NextResponse.json({ ok: false, error: "invalid_action" }, { status: 400 });
  }

  const updated = await updateMemorialStatus(synagogueId, memorialId, nextStatus, {
    approvedBy: access.ctx.email
  });
  if (updated.error || !updated.row) {
    return NextResponse.json({ ok: false, error: updated.error ?? "update_failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, data: updated.row });
}
