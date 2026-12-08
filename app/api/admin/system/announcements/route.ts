import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth";
import { countAdminPushSubscriptions } from "@/lib/admin-push-db";
import {
  createSystemAnnouncement,
  findAnnouncementBySourceHash,
  listSystemAnnouncements
} from "@/lib/system-announcements-db";
import { readPendingSystemUpdate } from "@/lib/system-update-pending";
import { vapidConfigured } from "@/lib/push-vapid";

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

/** רשימת הודעות + טיוטה מוכנה מקובץ pending בריפו */
export async function GET() {
  const auth = await requireSystem();
  if ("error" in auth) return auth.error;

  const list = await listSystemAnnouncements({ limit: 50 });
  if (list.error) {
    return NextResponse.json({ ok: false, error: list.error }, { status: 500 });
  }
  const subs = await countAdminPushSubscriptions();
  const pending = await readPendingSystemUpdate();
  const already = pending.hasContent
    ? await findAnnouncementBySourceHash(pending.sourceHash)
    : { row: null, error: null };

  return NextResponse.json({
    ok: true,
    data: {
      announcements: list.rows,
      subscriberCount: subs.count,
      vapidReady: vapidConfigured(),
      subscriberError: subs.error ?? null,
      pending: pending.hasContent
        ? {
            title: pending.title,
            summary: pending.summary,
            body: pending.body,
            actionItems: pending.actionItems,
            sourceHash: pending.sourceHash,
            itemCount: pending.items.length,
            alreadyPublishedId: already.row?.id ?? null
          }
        : null
    }
  });
}

/** יצירת טיוטה (ידנית או מתוך pending) */
export async function POST(request: Request) {
  const auth = await requireSystem();
  if ("error" in auth) return auth.error;

  const body = (await request.json()) as {
    title?: string;
    summary?: string;
    body?: string;
    actionItems?: string;
    sourceHash?: string | null;
    fromPending?: boolean;
  };

  let title = trimField(body.title, 120);
  let summary = trimField(body.summary, 280);
  let content = trimField(body.body, 20000);
  let actionItems = trimField(body.actionItems, 8000);
  let sourceHash = body.sourceHash ? String(body.sourceHash).trim() : null;

  if (body.fromPending) {
    const pending = await readPendingSystemUpdate();
    if (!pending.hasContent) {
      return NextResponse.json({ ok: false, error: "no_pending" }, { status: 400 });
    }
    title = title || pending.title;
    summary = summary || pending.summary;
    content = content || pending.body;
    actionItems = actionItems || pending.actionItems;
    sourceHash = pending.sourceHash;
  }

  if (!title) {
    return NextResponse.json({ ok: false, error: "missing_title" }, { status: 400 });
  }

  const created = await createSystemAnnouncement({
    title,
    summary,
    body: content,
    actionItems,
    createdBy: auth.ctx.email,
    sourceHash
  });
  if (created.error || !created.row) {
    return NextResponse.json({ ok: false, error: created.error ?? "save_failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, data: created.row });
}
