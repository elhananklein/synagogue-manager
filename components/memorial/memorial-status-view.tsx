"use client";

import { useEffect, useState } from "react";
import { MemorialBoard } from "@/components/display/memorial-board";
import { Button } from "@/components/ui/button";
import type { MemorialRecord } from "@/lib/memorial-types";
import { memorialStatusPath } from "@/lib/memorial-types";

const STATUS_HE: Record<string, string> = {
  pending: "ממתין לאישור הגבאי",
  awaiting_payment: "מאושר — יש להשלים תרומה",
  active: "פעיל על לוח הקיר",
  rejected: "נדחה",
  cancelled: "בוטל"
};

export function MemorialStatusView({
  synagogueId,
  memorialId
}: {
  synagogueId: string;
  memorialId: string;
}) {
  const [memorial, setMemorial] = useState<MemorialRecord | null>(null);
  const [donationUrl, setDonationUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/memorial/${encodeURIComponent(synagogueId)}/${encodeURIComponent(memorialId)}`, {
        cache: "no-store"
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: { memorial: MemorialRecord; donationUrl: string | null };
      };
      if (cancelled) return;
      if (!data.ok || !data.data) {
        setError("לא נמצאה ההזמנה.");
        return;
      }
      setMemorial(data.data.memorial);
      setDonationUrl(data.data.donationUrl);
    })();
    return () => {
      cancelled = true;
    };
  }, [synagogueId, memorialId]);

  if (error) return <p className="text-red-600">{error}</p>;
  if (!memorial) return <p className="text-muted-foreground">טוען…</p>;

  const statusPath = memorialStatusPath(synagogueId, memorialId);
  const absolute =
    typeof window !== "undefined" ? `${window.location.origin}${statusPath}` : statusPath;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(absolute);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-sm text-muted-foreground">{STATUS_HE[memorial.status] ?? memorial.status}</p>
        <h2 className="mt-1 text-xl font-bold">
          {memorial.inscriptionPrefix} {memorial.honoreeNames}
        </h2>
        {memorial.epithet ? <p className="mt-0.5 text-sm italic text-muted-foreground">{memorial.epithet}</p> : null}
        <p className="mt-1 text-sm text-muted-foreground">
          {memorial.displayFrom} – {memorial.displayUntil} · {memorial.totalPrice.toLocaleString("he-IL")} ₪
        </p>
      </div>

      <div className="memorial-preview-frame">
        <MemorialBoard items={[memorial]} highlightId={memorial.id} />
      </div>

      {memorial.status === "awaiting_payment" ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="font-medium text-amber-950">יש להסדיר תשלום מול הגבאי.</p>
          {donationUrl ? (
            <p className="mt-2">
              <a className="text-primary underline" href={donationUrl} target="_blank" rel="noreferrer">
                מעבר לקישור התרומה
              </a>
            </p>
          ) : (
            <p className="mt-2 text-amber-900">פרטי התשלום (אם נדרש) יתואמו מול הגבאי.</p>
          )}
        </div>
      ) : null}

      {memorial.status === "active" ? (
        <p className="text-sm text-green-800">
          ההנצחה תוצג על לוח הקיר בין {memorial.displayFrom} ל־{memorial.displayUntil}.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => void copyLink()}>
          {copied ? "הקישור הועתק" : "העתקת קישור סטטוס"}
        </Button>
        <Button type="button" variant="outline" asChild>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`סטטוס הזמנת הנצחה: ${absolute}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            שיתוף בוואטסאפ
          </a>
        </Button>
      </div>
    </div>
  );
}
