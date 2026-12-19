import { NextResponse } from "next/server";
import { hebrewDateLabelForIso, parashaOrChagLabel } from "@/lib/aliyah-slots";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import { listCongregants } from "@/lib/congregant-db";
import { isIsoDate } from "@/lib/hebrew-civil-date";
import {
  getServiceDutyActualsForDate,
  getServiceDutyPlan,
  saveServiceDutyActuals
} from "@/lib/service-duty-db";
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

  const [actuals, plan, congregants] = await Promise.all([
    getServiceDutyActualsForDate(minyanId, date),
    getServiceDutyPlan(synagogueId, minyanId, date),
    listCongregants(synagogueId)
  ]);
  if (actuals.error) return NextResponse.json({ ok: false, error: actuals.error }, { status: 500 });
  if (plan.error) return NextResponse.json({ ok: false, error: plan.error }, { status: 500 });

  return NextResponse.json({
    ok: true,
    data: {
      actuals: actuals.rows,
      plan: plan.plan,
      congregants: congregants.rows.filter((c) => c.isActive),
      parashaLabel: parashaOrChagLabel(date),
      hebrewDateLabel: hebrewDateLabelForIso(date)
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
    slots?: Array<{ roleKey?: string; congregantId?: string | null; guestName?: string }>;
  };
  const minyanId = String(body.minyanId ?? "").trim();
  const serviceDate = String(body.serviceDate ?? "").trim();
  if (!minyanId || !isIsoDate(serviceDate)) {
    return NextResponse.json({ ok: false, error: "invalid_params" }, { status: 400 });
  }

  const slots = SERVICE_DUTY_ROLE_KEYS.map((roleKey) => {
    const found = (body.slots ?? []).find((s) => s.roleKey === roleKey);
    return {
      roleKey,
      congregantId: found?.congregantId ? String(found.congregantId) : null,
      guestName: String(found?.guestName ?? "")
    };
  });
  for (const s of body.slots ?? []) {
    if (s.roleKey && !isServiceDutyRoleKey(String(s.roleKey))) {
      return NextResponse.json({ ok: false, error: "invalid_role" }, { status: 400 });
    }
  }

  const saved = await saveServiceDutyActuals({
    synagogueId,
    minyanId,
    serviceDate,
    parashaLabel: parashaOrChagLabel(serviceDate),
    hebrewDateLabel: hebrewDateLabelForIso(serviceDate),
    slots
  });
  if (!saved.ok) return NextResponse.json({ ok: false, error: saved.error ?? "save_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
