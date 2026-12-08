import { NextResponse } from "next/server";
import { getMemorial, getMemorialSettings } from "@/lib/memorial-db";
import { parseSynagogueId } from "@/lib/synagogue-id";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ synagogueId: string; id: string }> }
) {
  const { synagogueId: rawId, id } = await context.params;
  const synagogueId = parseSynagogueId(rawId ?? "");
  if (!synagogueId || !id) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  const found = await getMemorial(synagogueId, id);
  if (found.error === "not_found" || !found.row) {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  }
  if (found.error) {
    return NextResponse.json({ ok: false, error: found.error }, { status: 500 });
  }

  let donationUrl: string | null = null;
  if (found.row.status === "awaiting_payment") {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const messaging = await admin.from("synagogues").select("donation_url").eq("id", synagogueId).maybeSingle();
      const url =
        messaging.data && typeof (messaging.data as { donation_url?: string }).donation_url === "string"
          ? String((messaging.data as { donation_url?: string }).donation_url).trim()
          : "";
      donationUrl = url || null;
    }
  }

  const settings = await getMemorialSettings(synagogueId);

  return NextResponse.json({
    ok: true,
    data: {
      memorial: found.row,
      donationUrl,
      pricePerCellPerDay: settings.row?.pricePerCellPerDay ?? found.row.unitPrice
    }
  });
}
