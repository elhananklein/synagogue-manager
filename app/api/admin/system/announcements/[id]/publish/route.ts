import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth";
import { deliverAdminAnnouncementPush } from "@/lib/admin-push-send";
import { hashPendingContent } from "@/lib/system-update-pending";
import {
  getSystemAnnouncement,
  markSystemAnnouncementPublished,
  updateSystemAnnouncement
} from "@/lib/system-announcements-db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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

/**
 * פרסום הודעה + שליחת דחיפה לכל מנויי הגבאים.
 * אפשר לשלוח גם שדות לעדכון אחרון לפני הפרסום.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSystem();
  if ("error" in auth) return auth.error;
  const { id } = await context.params;

  let body: {
    title?: string;
    summary?: string;
    body?: string;
    actionItems?: string;
    sourceHash?: string;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const existing = await getSystemAnnouncement(id);
  if (existing.error === "not_found" || !existing.row) {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  }
  if (existing.error) {
    return NextResponse.json({ ok: false, error: existing.error }, { status: 500 });
  }

  if (existing.row.status === "published") {
    return NextResponse.json({ ok: false, error: "already_published" }, { status: 409 });
  }

  const title = trimField(body.title ?? existing.row.title, 120);
  if (!title) {
    return NextResponse.json({ ok: false, error: "missing_title" }, { status: 400 });
  }

  const summary = trimField(body.summary ?? existing.row.summary, 280);
  const content = trimField(body.body ?? existing.row.body, 20000);
  const actionItems = trimField(body.actionItems ?? existing.row.actionItems, 8000);
  const sourceHash =
    typeof body.sourceHash === "string" && body.sourceHash.trim()
      ? body.sourceHash.trim()
      : hashPendingContent({ title, summary, body: content, actionItems });

  const updated = await updateSystemAnnouncement(id, {
    title,
    summary,
    body: content,
    actionItems,
    sourceHash
  });
  if (updated.error || !updated.row) {
    return NextResponse.json({ ok: false, error: updated.error ?? "save_failed" }, { status: 500 });
  }

  const delivery = await deliverAdminAnnouncementPush(updated.row);
  if (!delivery.ok && delivery.error === "missing_vapid") {
    return NextResponse.json({ ok: false, error: "missing_vapid" }, { status: 503 });
  }
  if (!delivery.ok && delivery.error === "missing_admin_push_tables") {
    return NextResponse.json({ ok: false, error: "missing_admin_push_tables" }, { status: 500 });
  }

  const published = await markSystemAnnouncementPublished(id, {
    successCount: delivery.successCount,
    failCount: delivery.failCount,
    sourceHash
  });
  if (published.error || !published.row) {
    return NextResponse.json({ ok: false, error: published.error ?? "publish_failed" }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    data: published.row,
    delivery: {
      successCount: delivery.successCount,
      failCount: delivery.failCount,
      recipientCount: delivery.recipientCount
    }
  });
}
