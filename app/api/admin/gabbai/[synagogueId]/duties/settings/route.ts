import { NextResponse } from "next/server";
import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import {
  getServiceDutyMessageTemplate,
  getServiceDutySettings,
  saveServiceDutyMessageTemplate,
  upsertServiceDutySettings
} from "@/lib/service-duty-db";
import { resolveServiceDutyMessageTemplate } from "@/lib/service-duty-message";
import {
  DEFAULT_SERVICE_DUTY_WALL_SETTINGS,
  type ServiceDutyWallSettings
} from "@/lib/service-duty-roles";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  const access = await requireGabbaiSynagogue(synagogueId);
  if ("error" in access) return access.error;

  const minyanId = new URL(request.url).searchParams.get("minyanId")?.trim() ?? "";
  if (!minyanId) return NextResponse.json({ ok: false, error: "invalid_minyan" }, { status: 400 });

  const [settings, template] = await Promise.all([
    getServiceDutySettings(minyanId),
    getServiceDutyMessageTemplate(synagogueId)
  ]);
  if (settings.error && settings.error !== "missing_service_duty_tables") {
    return NextResponse.json({ ok: false, error: settings.error }, { status: 500 });
  }
  if (template.error && template.error !== "missing_service_duty_tables") {
    return NextResponse.json({ ok: false, error: template.error }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    data: {
      settings: settings.settings ?? DEFAULT_SERVICE_DUTY_WALL_SETTINGS,
      template: resolveServiceDutyMessageTemplate(template.template)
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
    settings?: Partial<ServiceDutyWallSettings>;
    template?: string;
  };
  const minyanId = String(body.minyanId ?? "").trim();
  if (!minyanId) return NextResponse.json({ ok: false, error: "invalid_minyan" }, { status: 400 });

  if (body.settings) {
    const current = await getServiceDutySettings(minyanId);
    const base = current.settings ?? DEFAULT_SERVICE_DUTY_WALL_SETTINGS;
    const next: ServiceDutyWallSettings = {
      showChazanKabbalat: body.settings.showChazanKabbalat ?? base.showChazanKabbalat,
      showChazanShacharit: body.settings.showChazanShacharit ?? base.showChazanShacharit,
      showChazanMusaf: body.settings.showChazanMusaf ?? base.showChazanMusaf,
      showBaalKoreh: body.settings.showBaalKoreh ?? base.showBaalKoreh,
      showAnimZemirot: body.settings.showAnimZemirot ?? base.showAnimZemirot,
      wallNameStyle: body.settings.wallNameStyle ?? base.wallNameStyle
    };
    const saved = await upsertServiceDutySettings(minyanId, next);
    if (saved.error) return NextResponse.json({ ok: false, error: saved.error }, { status: 500 });
  }

  if (typeof body.template === "string") {
    const saved = await saveServiceDutyMessageTemplate(synagogueId, body.template);
    if (!saved.ok) return NextResponse.json({ ok: false, error: saved.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
