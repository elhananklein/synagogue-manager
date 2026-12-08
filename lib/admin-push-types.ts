export type AdminPushSubscriptionRecord = {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
};

export type SystemAnnouncementStatus = "draft" | "published";

export type SystemAnnouncementRecord = {
  id: string;
  title: string;
  summary: string;
  body: string;
  actionItems: string;
  status: SystemAnnouncementStatus;
  publishedAt: string | null;
  createdBy: string | null;
  pushSuccessCount: number;
  pushFailCount: number;
  sourceHash: string | null;
  createdAt: string;
  updatedAt: string;
};

export function systemAnnouncementPath(id: string) {
  return `/admin/updates/${encodeURIComponent(id)}`;
}
