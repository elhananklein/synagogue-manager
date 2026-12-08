import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth";
import { getSystemAnnouncement, updateSystemAnnouncement } from "@/lib/system-announcements-db";

export const dynamic = "force-dynamic";

async function requireSystem() {
  const ctx = await getAdminContext();
  if (!ctx) return { error: NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 }) };
  if (ctx.role !== "system")
    return { error: NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 }) };
  return { ctx };
}

function trimField(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSystem();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const found = await getSystemAnnouncement(id);
  if (found.error === "not_found" || !found.row) {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  }
  if (found.error) {
    return NextResponse.json({ ok: false, error: found.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, data: found.row });
}

/** עדכון טיוטה (או תוכן שפורסם — בלי שליחה מחדש) */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSystem();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  const body = (await request.json()) as {
    title?: string;
    summary?: string;
    body?: string;
    actionItems?: string;
  };
  const title = trimField(body.title, 120);
  if (!title) {
    return NextResponse.json({ ok: false, error: "missing_title" }, { status: 400 });
  }

  const updated = await updateSystemAnnouncement(id, {
    title,
    summary: trimField(body.summary, 280),
    body: trimField(body.body, 20000),
    actionItems: trimField(body.actionItems, 8000)
  });
  if (updated.error === "not_found" || !updated.row) {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  }
  if (updated.error) {
    return NextResponse.json({ ok: false, error: updated.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, data: updated.row });
}
