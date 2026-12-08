"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MemorialBoard } from "@/components/display/memorial-board";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { memorialPublicPath, memorialStatusPath, type MemorialRecord } from "@/lib/memorial-types";

const STATUS_HE: Record<string, string> = {
  pending: "ממתין לאישור",
  awaiting_payment: "ממתין לתשלום",
  active: "פעיל על הקיר",
  rejected: "נדחה",
  cancelled: "נמחק"
};

function daysWaiting(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function MemorialsPanel({ synagogueId }: { synagogueId: string }) {
  const [items, setItems] = useState<MemorialRecord[]>([]);
  const [price, setPrice] = useState("0");
  const [enabled, setEnabled] = useState(true);
  const [donationUrl, setDonationUrl] = useState("");
  const [filterToday, setFilterToday] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/memorials`, { cache: "no-store" });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      data?: {
        memorials: MemorialRecord[];
        settings: { pricePerCellPerDay: number; enabled: boolean } | null;
        donationUrl: string;
      };
    };
    if (!data.ok || !data.data) {
      setError(data.error === "missing_memorial_tables" ? "חסרות טבלאות — הריצו memorial-board-migration.sql" : data.error || "שגיאה");
      return;
    }
    setItems(data.data.memorials);
    setPrice(String(data.data.settings?.pricePerCellPerDay ?? 0));
    setEnabled(data.data.settings?.enabled !== false);
    setDonationUrl(data.data.donationUrl || "");
    setError(null);
  }, [synagogueId]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => {
    const today = todayIso();
    return items.filter((m) => {
      if (filterToday) {
        return m.status === "active" && m.displayFrom <= today && m.displayUntil >= today;
      }
      return m.status !== "cancelled";
    });
  }, [items, filterToday]);

  const activeToday = useMemo(() => {
    const today = todayIso();
    return items.filter((m) => m.status === "active" && m.displayFrom <= today && m.displayUntil >= today);
  }, [items]);

  async function saveSettings() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/memorials`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "settings", pricePerCellPerDay: Number(price), enabled })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setError(data.error || "שמירה נכשלה");
        return;
      }
      setMessage("ההגדרות נשמרו");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function act(memorialId: string, action: string) {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/memorials`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, memorialId })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setError(data.error || "הפעולה נכשלה");
        return;
      }
      setMessage("עודכן");
      await load();
    } finally {
      setBusy(false);
    }
  }

  function absoluteUrl(path: string) {
    return `${window.location.origin}${path}`;
  }

  function copySummary(m: MemorialRecord) {
    const statusUrl = absoluteUrl(memorialStatusPath(synagogueId, m.id));
    const text = [
      `${m.inscriptionPrefix} ${m.honoreeNames}${m.epithet ? ` · ${m.epithet}` : ""}`,
      `תאריכים: ${m.displayFrom} – ${m.displayUntil}`,
      `משבצות: ${m.cellCount} · סכום: ${m.totalPrice} ₪`,
      `סטטוס: ${STATUS_HE[m.status] ?? m.status}`,
      `קישור: ${statusUrl}`
    ].join("\n");
    void navigator.clipboard.writeText(text).then(() => setMessage("הסיכום הועתק"));
  }

  const publicPath = memorialPublicPath(synagogueId);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>הגדרות הנצחות</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <label className="grid gap-1 text-sm">
            <span>מחיר למשבצת ליום (₪)</span>
            <input
              className="h-10 max-w-xs rounded-md border border-border bg-background px-3"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            דף ההזמנה הציבורי פתוח
          </label>
          <p className="text-sm text-muted-foreground">
            קישור הזמנה:{" "}
            <button
              type="button"
              className="underline break-all"
              onClick={() => void navigator.clipboard.writeText(absoluteUrl(publicPath))}
            >
              {publicPath}
            </button>
          </p>
          {donationUrl ? (
            <p className="text-sm text-muted-foreground">קישור תרומה מוגדר — יוצג למנציח אחרי אישור.</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              אין קישור תרומה בהגדרות — אפשר לאשר בכל זאת (תשלום בדרכים אחרות, או ללא עלות).
            </p>
          )}
          <Button type="button" disabled={busy} onClick={() => void saveSettings()}>
            שמירת הגדרות
          </Button>
        </CardContent>
      </Card>

      {activeToday.length ? (
        <Card>
          <CardHeader>
            <CardTitle>היום על הקיר</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="memorial-preview-frame">
              <MemorialBoard items={activeToday} />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>הזמנות</CardTitle>
            <label className="inline-flex items-center gap-2 text-sm font-normal">
              <input type="checkbox" checked={filterToday} onChange={(e) => setFilterToday(e.target.checked)} />
              רק היום על הקיר
            </label>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {visible.map((m) => {
            const wait = daysWaiting(m.createdAt);
            return (
              <div key={m.id} className="rounded-md border border-border p-3 text-sm">
                <div className="font-semibold">
                  {m.inscriptionPrefix} {m.honoreeNames}
                  {m.epithet ? <span className="font-normal text-muted-foreground"> · {m.epithet}</span> : null}
                </div>
                <div className="text-muted-foreground">
                  {STATUS_HE[m.status] ?? m.status}
                  {m.status === "pending" || m.status === "awaiting_payment" ? ` · ממתין ${wait} ימים` : ""}
                  {" · "}
                  {m.displayFrom}–{m.displayUntil} · {m.cellCount} משבצות · {m.totalPrice} ₪
                </div>
                <div className="mt-1 text-muted-foreground">
                  {m.requesterName || m.requesterPhone
                    ? `קשר: ${[m.requesterName, m.requesterPhone, m.requesterEmail].filter(Boolean).join(" · ")}`
                    : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.status === "pending" ? (
                    <Button type="button" size="sm" disabled={busy} onClick={() => void act(m.id, "approve")}>
                      אשר
                    </Button>
                  ) : null}
                  {m.status === "awaiting_payment" ? (
                    <Button type="button" size="sm" disabled={busy} onClick={() => void act(m.id, "mark_paid")}>
                      סמן שולם / פרסם על הקיר
                    </Button>
                  ) : null}
                  {m.status === "active" ? (
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void act(m.id, "unmark_paid")}>
                      בטל סימון שולם
                    </Button>
                  ) : null}
                  {m.status === "awaiting_payment" || m.status === "active" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void act(m.id, "revoke_approval")}
                    >
                      בטל אישור
                    </Button>
                  ) : null}
                  {m.status === "pending" ? (
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void act(m.id, "reject")}>
                      דחה
                    </Button>
                  ) : null}
                  {m.status !== "cancelled" ? (
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void act(m.id, "delete")}>
                      מחק
                    </Button>
                  ) : null}
                  <Button type="button" size="sm" variant="outline" onClick={() => copySummary(m)}>
                    העתק סיכום
                  </Button>
                </div>
              </div>
            );
          })}
          {!visible.length ? <p className="text-muted-foreground">אין הזמנות להצגה.</p> : null}
        </CardContent>
      </Card>

      {message ? <p className="text-sm text-green-700">{message}</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
