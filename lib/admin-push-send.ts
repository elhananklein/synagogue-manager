import webpush from "web-push";
import {
  deleteDeadAdminPushSubscription,
  listAdminPushSubscriptions
} from "@/lib/admin-push-db";
import { systemAnnouncementPath, type SystemAnnouncementRecord } from "@/lib/admin-push-types";
import { getVapidPrivateKey, getVapidPublicKey, getVapidSubject, vapidConfigured } from "@/lib/push-vapid";
import { getPublicSiteUrl } from "@/lib/site-url";

let vapidReady = false;

function ensureVapid() {
  if (vapidReady) return true;
  const publicKey = getVapidPublicKey();
  const privateKey = getVapidPrivateKey();
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(getVapidSubject(), publicKey, privateKey);
  vapidReady = true;
  return true;
}

/** שליחת דחיפה לכל מנויי מנהלים/גבאים על הודעת עדכון מערכת */
export async function deliverAdminAnnouncementPush(announcement: SystemAnnouncementRecord) {
  if (!vapidConfigured() || !ensureVapid()) {
    return { ok: false as const, error: "missing_vapid", successCount: 0, failCount: 0, recipientCount: 0 };
  }

  const subs = await listAdminPushSubscriptions();
  if (subs.error) {
    return { ok: false as const, error: subs.error, successCount: 0, failCount: 0, recipientCount: 0 };
  }

  const url = `${getPublicSiteUrl()}${systemAnnouncementPath(announcement.id)}`;
  const payload = JSON.stringify({
    title: `עדכון מערכת: ${announcement.title}`,
    body: announcement.summary || "יש עדכונים חדשים במערכת — לחצו לפרטים",
    url,
    messageId: announcement.id
  });

  let successCount = 0;
  let failCount = 0;

  for (const sub of subs.rows) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth }
        },
        payload,
        { TTL: 60 * 60 * 24, urgency: "normal" }
      );
      successCount += 1;
    } catch (error) {
      failCount += 1;
      const statusCode =
        error && typeof error === "object" && "statusCode" in error
          ? Number((error as { statusCode?: number }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        await deleteDeadAdminPushSubscription(sub.endpoint);
      }
    }
  }

  return {
    ok: true as const,
    successCount,
    failCount,
    recipientCount: subs.rows.length
  };
}
