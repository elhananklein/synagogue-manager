import { NextResponse } from "next/server";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import { listCongregants } from "@/lib/congregant-db";
import {
  bulkUpsertCongregantServicePrefs,
  getCongregantServicePrefs,
  upsertCongregantServicePrefs
} from "@/lib/service-duty-db";
import type { ServiceDutyPrefs } from "@/lib/service-duty-roles";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const list = await listCongregants(synagogueId);
  if (list.error) return NextResponse.json({ ok: false, error: list.error }, { status: 500 });
  const prefs = await getCongregantServicePrefs(list.rows.map((c) => c.id));
  if (prefs.error) return NextResponse.json({ ok: false, error: prefs.error }, { status: 500 });
  return NextResponse.json({ ok: true, data: Object.fromEntries(prefs.map) });
}

export async function PATCH(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const body = (await request.json()) as {
    congregantId?: string;
    congregantIds?: string[] | "all_active";
    patch?: Partial<ServiceDutyPrefs>;
  };
  const patch = body.patch ?? {};
  if (
    patch.willingChazan === undefined &&
    patch.willingBaalKoreh === undefined &&
    patch.willingAnimZemirot === undefined
  ) {
    return NextResponse.json({ ok: false, error: "empty_patch" }, { status: 400 });
  }

  if (body.congregantId) {
    const saved = await upsertCongregantServicePrefs(String(body.congregantId), patch);
    if (saved.error) return NextResponse.json({ ok: false, error: saved.error }, { status: 500 });
    return NextResponse.json({ ok: true, data: saved.prefs });
  }

  let ids: string[] = [];
  if (body.congregantIds === "all_active") {
    const list = await listCongregants(synagogueId);
    if (list.error) return NextResponse.json({ ok: false, error: list.error }, { status: 500 });
    ids = list.rows.filter((c) => c.isActive && !c.isGuest).map((c) => c.id);
  } else if (Array.isArray(body.congregantIds)) {
    ids = body.congregantIds.map(String).filter(Boolean);
  } else {
    return NextResponse.json({ ok: false, error: "missing_ids" }, { status: 400 });
  }

  const saved = await bulkUpsertCongregantServicePrefs(ids, patch);
  if (saved.error) return NextResponse.json({ ok: false, error: saved.error }, { status: 500 });
  return NextResponse.json({ ok: true, data: { updated: saved.updated } });
}
