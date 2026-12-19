import { NextResponse } from "next/server";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import { listCongregants } from "@/lib/congregant-db";
import { isIsoDate } from "@/lib/hebrew-civil-date";
import { getServiceDutyPlan, getCongregantServicePrefs, saveServiceDutyPlan } from "@/lib/service-duty-db";
import type { ServiceDutySlot } from "@/lib/service-duty-db";
import { isServiceDutyRoleKey, SERVICE_DUTY_ROLE_KEYS } from "@/lib/service-duty-roles";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const url = new URL(request.url);
  const minyanId = url.searchParams.get("minyanId")?.trim() ?? "";
  const date = url.searchParams.get("date")?.trim() ?? "";
  if (!minyanId || !isIsoDate(date)) {
    return NextResponse.json({ ok: false, error: "invalid_params" }, { status: 400 });
  }

  const [plan, congregants] = await Promise.all([
    getServiceDutyPlan(synagogueId, minyanId, date),
    listCongregants(synagogueId)
  ]);
  if (plan.error) return NextResponse.json({ ok: false, error: plan.error }, { status: 500 });
  if (congregants.error) return NextResponse.json({ ok: false, error: congregants.error }, { status: 500 });

  const prefs = await getCongregantServicePrefs(congregants.rows.map((c) => c.id));
  if (prefs.error && prefs.error !== "missing_service_duty_tables") {
    return NextResponse.json({ ok: false, error: prefs.error }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    data: {
      plan: plan.plan,
      congregants: congregants.rows.filter((c) => c.isActive && !c.isGuest),
      prefs: Object.fromEntries(prefs.map)
    }
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const body = (await request.json()) as {
    minyanId?: string;
    serviceDate?: string;
    slots?: Array<{
      roleKey?: string;
      congregantId?: string | null;
      guestName?: string;
      locked?: boolean;
      notes?: string;
    }>;
  };
  const minyanId = String(body.minyanId ?? "").trim();
  const serviceDate = String(body.serviceDate ?? "").trim();
  if (!minyanId || !isIsoDate(serviceDate)) {
    return NextResponse.json({ ok: false, error: "invalid_params" }, { status: 400 });
  }

  const slots: ServiceDutySlot[] = SERVICE_DUTY_ROLE_KEYS.map((roleKey) => {
    const found = (body.slots ?? []).find((s) => s.roleKey === roleKey);
    return {
      roleKey,
      congregantId: found?.congregantId ? String(found.congregantId) : null,
      guestName: String(found?.guestName ?? ""),
      locked: Boolean(found?.locked),
      notes: String(found?.notes ?? "")
    };
  });

  for (const s of body.slots ?? []) {
    if (s.roleKey && !isServiceDutyRoleKey(String(s.roleKey))) {
      return NextResponse.json({ ok: false, error: "invalid_role" }, { status: 400 });
    }
  }

  const saved = await saveServiceDutyPlan({ synagogueId, minyanId, serviceDate, slots });
  if (saved.error || !saved.plan) {
    return NextResponse.json({ ok: false, error: saved.error ?? "save_failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, data: saved.plan });
}
