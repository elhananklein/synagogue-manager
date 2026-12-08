"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SystemAnnouncementRecord } from "@/lib/admin-push-types";

type FormState = {
  title: string;
  summary: string;
  body: string;
  actionItems: string;
  sourceHash: string | null;
};

type PendingPayload = {
  title: string;
  summary: string;
  body: string;
  actionItems: string;
  sourceHash: string;
  itemCount: number;
  alreadyPublishedId: string | null;
};

const EMPTY: FormState = { title: "", summary: "", body: "", actionItems: "", sourceHash: null };

function mapError(error?: string) {
  if (!error) return "הפעולה נכשלה";
  const map: Record<string, string> = {
    missing_title: "יש להזין כותרת.",
    missing_vapid: "חסרים מפתחות VAPID בסביבה.",
    missing_admin_push_tables: "חסרות טבלאות. הריצו supabase/system-announcements-migration.sql",
    already_published: "ההודעה כבר פורסמה.",
    no_pending: "אין טיוטה ממתינה בקובץ החידושים.",
    not_found: "ההודעה לא נמצאה.",
    forbidden: "אין הרשאה.",
    unauthorized: "יש להתחבר מחדש."
  };
  return map[error] || error;
}

function formatDate(iso: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("he-IL");
  } catch {
    return iso;
  }
}

export function SystemAnnouncementsPanel() {
  const [items, setItems] = useState<SystemAnnouncementRecord[]>([]);
  const [subscriberCount, setSubscriberCount] = useState(0);
  const [vapidReady, setVapidReady] = useState(true);
  const [pendingMeta, setPendingMeta] = useState<PendingPayload | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedPending, setLoadedPending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/system/announcements", { cache: "no-store" });
    const payload = (await res.json()) as {
      ok?: boolean;
      error?: string;
      data?: {
        announcements: SystemAnnouncementRecord[];
        subscriberCount: number;
        vapidReady: boolean;
        pending: PendingPayload | null;
      };
    };
    if (!payload.ok || !payload.data) {
      setError(mapError(payload.error));
      return;
    }
    setItems(payload.data.announcements);
    setSubscriberCount(payload.data.subscriberCount);
    setVapidReady(payload.data.vapidReady);
    setPendingMeta(payload.data.pending);
    setError(null);

    // טעינה ראשונה בלבד — ממלאים את הטופס מהטיוטה המוכנה
    if (!loadedPending && payload.data.pending && !payload.data.pending.alreadyPublishedId) {
      const p = payload.data.pending;
      setForm({
        title: p.title,
        summary: p.summary,
        body: p.body,
        actionItems: p.actionItems,
        sourceHash: p.sourceHash
      });
      setLoadedPending(true);
    } else if (!loadedPending) {
      setLoadedPending(true);
    }
  }, [loadedPending]);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(item: SystemAnnouncementRecord) {
    setEditingId(item.id);
    setForm({
      title: item.title,
      summary: item.summary,
      body: item.body,
      actionItems: item.actionItems,
      sourceHash: item.sourceHash
    });
    setMessage(null);
    setError(null);
  }

  function loadPendingIntoForm() {
    if (!pendingMeta) return;
    setEditingId(null);
    setForm({
      title: pendingMeta.title,
      summary: pendingMeta.summary,
      body: pendingMeta.body,
      actionItems: pendingMeta.actionItems,
      sourceHash: pendingMeta.sourceHash
    });
    setMessage("נטענה הטיוטה המוכנה מהריפו");
    setError(null);
  }

  async function saveDraft() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      if (editingId) {
        const res = await fetch(`/api/admin/system/announcements/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: form.title,
            summary: form.summary,
            body: form.body,
            actionItems: form.actionItems
          })
        });
        const payload = (await res.json()) as { ok?: boolean; error?: string };
        if (!payload.ok) {
          setError(mapError(payload.error));
          return;
        }
        setMessage("הטיוטה נשמרה");
      } else {
        const res = await fetch("/api/admin/system/announcements", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: form.title,
            summary: form.summary,
            body: form.body,
            actionItems: form.actionItems,
            sourceHash: form.sourceHash,
            fromPending: Boolean(form.sourceHash && pendingMeta?.sourceHash === form.sourceHash)
          })
        });
        const payload = (await res.json()) as { ok?: boolean; error?: string; data?: SystemAnnouncementRecord };
        if (!payload.ok || !payload.data) {
          setError(mapError(payload.error));
          return;
        }
        setEditingId(payload.data.id);
        setMessage("טיוטה נוצרה במסד");
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      let id = editingId;
      if (!id) {
        if (!form.title.trim()) {
          setError(mapError("missing_title"));
          return;
        }
        if (!window.confirm("לאשר ולשלוח דחיפה לכל הגבאים שאישרו התראות?")) return;
        const createRes = await fetch("/api/admin/system/announcements", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: form.title,
            summary: form.summary,
            body: form.body,
            actionItems: form.actionItems,
            sourceHash: form.sourceHash,
            fromPending: Boolean(form.sourceHash && pendingMeta?.sourceHash === form.sourceHash)
          })
        });
        const created = (await createRes.json()) as {
          ok?: boolean;
          error?: string;
          data?: SystemAnnouncementRecord;
        };
        if (!created.ok || !created.data) {
          setError(mapError(created.error));
          return;
        }
        id = created.data.id;
        setEditingId(id);
      } else if (!window.confirm("לאשר ולשלוח דחיפה לכל הגבאים שאישרו התראות?")) {
        return;
      }

      const res = await fetch(`/api/admin/system/announcements/${id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          summary: form.summary,
          body: form.body,
          actionItems: form.actionItems,
          sourceHash: form.sourceHash
        })
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        error?: string;
        delivery?: { successCount: number; failCount: number; recipientCount: number };
      };
      if (!payload.ok) {
        setError(mapError(payload.error));
        return;
      }
      const d = payload.delivery;
      setMessage(
        d
          ? `פורסם ונשלח. מנויים: ${d.recipientCount} (הצלחה ${d.successCount}, כשל ${d.failCount}).`
          : "פורסם."
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  const pendingAlreadySent = Boolean(pendingMeta?.alreadyPublishedId);
  const showingPending =
    Boolean(pendingMeta) && form.sourceHash != null && form.sourceHash === pendingMeta?.sourceHash;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>טיוטה מוכנה לאישור</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            החידושים נצברים בקובץ <code className="text-xs">content/system-updates/pending.json</code> בזמן
            הפיתוח. כאן רק עוברים, מתקנים הוראות אם צריך, ומאשרים שליחה.
          </p>
          <p className="text-sm text-muted-foreground">
            מנויים פעילים: {subscriberCount}
            {!vapidReady ? " · חסרים מפתחות VAPID" : ""}
            {pendingMeta ? ` · ${pendingMeta.itemCount || "—"} סעיפים בטיוטה` : ""}
          </p>

          {!pendingMeta ? (
            <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
              אין כרגע טיוטה ממתינה בריפו. אחרי שיפורים חדשים היא תופיע כאן אוטומטית.
            </p>
          ) : pendingAlreadySent && showingPending ? (
            <p className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              הטיוטה הנוכחית מהריפו כבר פורסמה.{" "}
              <Link className="underline" href={`/admin/updates/${pendingMeta.alreadyPublishedId}`}>
                לצפייה בהודעה
              </Link>
            </p>
          ) : null}

          {pendingMeta && !showingPending ? (
            <Button type="button" variant="outline" disabled={busy} onClick={loadPendingIntoForm}>
              טען שוב את הטיוטה המוכנה
            </Button>
          ) : null}

          <label className="text-sm font-medium">כותרת</label>
          <input
            className="h-10 rounded-md border border-border bg-background px-3"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          />
          <label className="text-sm font-medium">תקציר לדחיפה</label>
          <input
            className="h-10 rounded-md border border-border bg-background px-3"
            value={form.summary}
            onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
            maxLength={280}
          />
          <label className="text-sm font-medium">מה חדש</label>
          <textarea
            className="min-h-[140px] rounded-md border border-border bg-background px-3 py-2"
            value={form.body}
            onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
          />
          <label className="text-sm font-medium">הוראות פעולה לגבאים</label>
          <textarea
            className="min-h-[100px] rounded-md border border-border bg-background px-3 py-2"
            value={form.actionItems}
            onChange={(e) => setForm((f) => ({ ...f, actionItems: e.target.value }))}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              disabled={busy || !vapidReady || !form.title.trim() || (pendingAlreadySent && showingPending)}
              onClick={() => void publish()}
            >
              אשר ושלח דחיפה
            </Button>
            <Button type="button" variant="outline" disabled={busy || !form.title.trim()} onClick={() => void saveDraft()}>
              שמור טיוטה במסד
            </Button>
            {editingId ? (
              <Link className="text-sm text-primary underline" href={`/admin/updates/${editingId}`} target="_blank">
                תצוגה מקדימה
              </Link>
            ) : null}
          </div>
          {message ? <p className="text-sm text-green-700">{message}</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>היסטוריית פרסומים</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="rounded-md border border-border p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{item.title}</div>
                    <div className="text-muted-foreground">
                      {item.status === "published" ? "פורסם" : "טיוטה"}
                      {item.status === "published"
                        ? ` · ${formatDate(item.publishedAt)}`
                        : ` · נוצר ${formatDate(item.createdAt)}`}
                      {item.status === "published"
                        ? ` · דחיפה: ${item.pushSuccessCount} הצליחו / ${item.pushFailCount} נכשלו`
                        : ""}
                    </div>
                  </div>
                  <div className="flex gap-3">
                    {item.status === "draft" ? (
                      <button type="button" className="text-primary underline" onClick={() => startEdit(item)}>
                        המשך עריכה
                      </button>
                    ) : null}
                    <Link className="text-primary underline" href={`/admin/updates/${item.id}`}>
                      צפייה
                    </Link>
                  </div>
                </div>
              </li>
            ))}
            {!items.length ? <li className="text-muted-foreground">עדיין אין פרסומים.</li> : null}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
