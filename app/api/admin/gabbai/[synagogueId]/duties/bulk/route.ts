import { NextResponse } from "next/server";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import { listCongregants } from "@/lib/congregant-db";
import { isIsoDate } from "@/lib/hebrew-civil-date";
import {
  getCongregantServicePrefs,
  getServiceDutyPlan,
  saveServiceDutyPlan,
  type ServiceDutySlot
} from "@/lib/service-duty-db";
import { buildServiceDutyQueue, listShabbatDatesInRange } from "@/lib/service-duty-queue";
import { isServiceDutyRoleKey, type ServiceDutyRoleKey } from "@/lib/service-duty-roles";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const body = (await request.json()) as {
    minyanId?: string;
    roleKey?: string;
    from?: string;
    until?: string;
    mode?: "fixed" | "rotate";
    congregantId?: string | null;
  };

  const minyanId = String(body.minyanId ?? "").trim();
  const roleKey = String(body.roleKey ?? "").trim();
  const from = String(body.from ?? "").trim();
  const until = String(body.until ?? "").trim();
  const mode = body.mode === "rotate" ? "rotate" : "fixed";
  if (!minyanId || !isServiceDutyRoleKey(roleKey) || !isIsoDate(from) || !isIsoDate(until) || until < from) {
    return NextResponse.json({ ok: false, error: "invalid_params" }, { status: 400 });
  }

  const dates = listShabbatDatesInRange(from, until);
  if (!dates.length) return NextResponse.json({ ok: false, error: "no_dates" }, { status: 400 });

  let rotateIds: string[] = [];
  if (mode === "rotate") {
    const congregants = await listCongregants(synagogueId);
    if (congregants.error) return NextResponse.json({ ok: false, error: congregants.error }, { status: 500 });
    const prefs = await getCongregantServicePrefs(congregants.rows.map((c) => c.id));
    if (prefs.error) return NextResponse.json({ ok: false, error: prefs.error }, { status: 500 });
    const queue = await buildServiceDutyQueue({
      minyanId,
      roleKey: roleKey as ServiceDutyRoleKey,
      congregants: congregants.rows,
      prefs: prefs.map
    });
    if (queue.error) return NextResponse.json({ ok: false, error: queue.error }, { status: 500 });
    rotateIds = queue.entries.map((e) => e.congregantId);
    if (!rotateIds.length) return NextResponse.json({ ok: false, error: "no_candidates" }, { status: 400 });
  } else {
    const cid = String(body.congregantId ?? "").trim();
    if (!cid) return NextResponse.json({ ok: false, error: "missing_congregant" }, { status: 400 });
  }

  let updated = 0;
  let skippedLocked = 0;
  let rotateIndex = 0;

  for (const serviceDate of dates) {
    const existing = await getServiceDutyPlan(synagogueId, minyanId, serviceDate);
    if (existing.error || !existing.plan) {
      return NextResponse.json({ ok: false, error: existing.error ?? "load_failed" }, { status: 500 });
    }
    const slots: ServiceDutySlot[] = existing.plan.slots.map((s) => ({ ...s }));
    const idx = slots.findIndex((s) => s.roleKey === roleKey);
    if (idx < 0) continue;
    if (slots[idx].locked) {
      skippedLocked += 1;
      continue;
    }
    const congregantId =
      mode === "fixed" ? String(body.congregantId) : rotateIds[rotateIndex % rotateIds.length];
    if (mode === "rotate") rotateIndex += 1;
    slots[idx] = {
      ...slots[idx],
      congregantId,
      guestName: ""
    };
    const saved = await saveServiceDutyPlan({ synagogueId, minyanId, serviceDate, slots });
    if (saved.error) return NextResponse.json({ ok: false, error: saved.error }, { status: 500 });
    updated += 1;
  }

  return NextResponse.json({ ok: true, data: { updated, skippedLocked, dates: dates.length } });
}
