import { NextResponse } from "next/server";
import { hebrewDateLabelForIso, jerusalemTodayIso, listAliyahOccasionOptions, parashaOrChagLabel } from "@/lib/aliyah-slots";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import { listCongregants } from "@/lib/congregant-db";
import { congregantDisplayName } from "@/lib/congregant-types";
import { isIsoDate } from "@/lib/hebrew-civil-date";
import {
  getServiceDutyMessageTemplate,
  getServiceDutyPlan,
  logServiceDutyMessage
} from "@/lib/service-duty-db";
import { renderServiceDutyMessage, whatsappLink } from "@/lib/service-duty-message";
import { isServiceDutyRoleKey, serviceDutyRoleLabel, type ServiceDutyRoleKey } from "@/lib/service-duty-roles";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

function nextShabbatIso() {
  const today = jerusalemTodayIso();
  const opts = listAliyahOccasionOptions(today, 14);
  const upcoming = opts.find((o) => o.iso >= today);
  return upcoming?.iso ?? today;
}

export async function GET(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const url = new URL(request.url);
  const minyanId = url.searchParams.get("minyanId")?.trim() ?? "";
  const date = url.searchParams.get("date")?.trim() || nextShabbatIso();
  if (!minyanId || !isIsoDate(date)) {
    return NextResponse.json({ ok: false, error: "invalid_params" }, { status: 400 });
  }

  const [plan, congregants, template] = await Promise.all([
    getServiceDutyPlan(synagogueId, minyanId, date),
    listCongregants(synagogueId),
    getServiceDutyMessageTemplate(synagogueId)
  ]);
  if (plan.error) return NextResponse.json({ ok: false, error: plan.error }, { status: 500 });
  if (congregants.error) return NextResponse.json({ ok: false, error: congregants.error }, { status: 500 });

  const byId = new Map(congregants.rows.map((c) => [c.id, c]));
  const parashaLabel = parashaOrChagLabel(date);
  const hebrewDateLabel = hebrewDateLabelForIso(date);

  const rows = (plan.plan?.slots ?? [])
    .filter((s) => s.congregantId || s.guestName.trim())
    .map((s) => {
      const c = s.congregantId ? byId.get(s.congregantId) : null;
      const firstName = c?.firstName?.trim() || s.guestName.trim() || "תורן";
      const text = renderServiceDutyMessage(template.template, {
        firstName,
        roleKey: s.roleKey,
        parashaLabel,
        hebrewDateLabel
      });
      const phone = c?.phone ?? "";
      const link = phone ? whatsappLink(phone, text) : null;
      return {
        roleKey: s.roleKey,
        roleLabel: serviceDutyRoleLabel(s.roleKey),
        congregantId: s.congregantId,
        name: c ? congregantDisplayName(c) : s.guestName || "אורח",
        phone,
        messageText: text,
        whatsappUrl: link
      };
    });

  return NextResponse.json({
    ok: true,
    data: { serviceDate: date, parashaLabel, hebrewDateLabel, rows }
  });
}

export async function POST(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const body = (await request.json()) as {
    minyanId?: string;
    serviceDate?: string;
    roleKey?: string;
    congregantId?: string | null;
  };
  const minyanId = String(body.minyanId ?? "").trim();
  const serviceDate = String(body.serviceDate ?? "").trim();
  const roleKey = String(body.roleKey ?? "").trim();
  if (!minyanId || !isIsoDate(serviceDate) || !isServiceDutyRoleKey(roleKey)) {
    return NextResponse.json({ ok: false, error: "invalid_params" }, { status: 400 });
  }
  const logged = await logServiceDutyMessage({
    synagogueId,
    minyanId,
    serviceDate,
    roleKey: roleKey as ServiceDutyRoleKey,
    congregantId: body.congregantId ? String(body.congregantId) : null
  });
  if (!logged.ok) return NextResponse.json({ ok: false, error: logged.error }, { status: 500 });
  return NextResponse.json({ ok: true });
}
