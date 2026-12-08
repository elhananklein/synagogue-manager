import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth";
import {
  deleteAdminPushSubscriptionByEndpoint,
  upsertAdminPushSubscription
} from "@/lib/admin-push-db";
import { vapidConfigured } from "@/lib/push-vapid";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Body = {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
};

/** הרשמת גבאי/מנהל להתראות עדכוני מערכת */
export async function POST(request: Request) {
  const ctx = await getAdminContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  if (!vapidConfigured()) {
    return NextResponse.json({ ok: false, error: "missing_vapid" }, { status: 503 });
  }

  const body = (await request.json()) as Body;
  const endpoint = String(body.endpoint ?? "").trim();
  const p256dh = String(body.keys?.p256dh ?? "").trim();
  const auth = String(body.keys?.auth ?? "").trim();
  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ ok: false, error: "invalid_subscription" }, { status: 400 });
  }

  const saved = await upsertAdminPushSubscription({
    userId: ctx.userId,
    endpoint,
    p256dh,
    auth,
    userAgent: request.headers.get("user-agent")
  });
  if (saved.error || !saved.row) {
    return NextResponse.json({ ok: false, error: saved.error ?? "save_failed" }, { status: 400 });
  }
  return NextResponse.json({ ok: true, data: { id: saved.row.id } });
}

export async function DELETE(request: Request) {
  const ctx = await getAdminContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const body = (await request.json()) as { endpoint?: string };
  const endpoint = String(body.endpoint ?? "").trim();
  if (!endpoint) {
    return NextResponse.json({ ok: false, error: "invalid_subscription" }, { status: 400 });
  }
  const result = await deleteAdminPushSubscriptionByEndpoint(endpoint, ctx.userId);
  if (result.error) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
