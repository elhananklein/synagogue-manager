"use client";

import { useCallback, useEffect, useState } from "react";
import { ServiceDutySubnav } from "@/components/admin/service-duty-subnav";
import { Button } from "@/components/ui/button";
import { useGabbaiWorkspace } from "@/lib/gabbai-workspace";

type Row = {
  roleKey: string;
  roleLabel: string;
  congregantId: string | null;
  name: string;
  phone: string;
  messageText: string;
  whatsappUrl: string | null;
};

export function ServiceDutiesMessagesPanel({ synagogueId }: { synagogueId: string }) {
  const { minyanim, isLoading, error: loadError } = useGabbaiWorkspace(synagogueId);
  const [minyanId, setMinyanId] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const [parashaLabel, setParashaLabel] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!minyanId && minyanim[0]?.id) setMinyanId(minyanim[0].id);
  }, [minyanim, minyanId]);

  const load = useCallback(async () => {
    if (!minyanId) return;
    setError(null);
    const res = await fetch(
      `/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/messages?minyanId=${encodeURIComponent(minyanId)}`,
      { cache: "no-store" }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      data?: { serviceDate: string; parashaLabel: string; rows: Row[] };
    };
    if (!data.ok || !data.data) {
      setError(data.error || "שגיאה בטעינה");
      return;
    }
    setServiceDate(data.data.serviceDate);
    setParashaLabel(data.data.parashaLabel);
    setRows(data.data.rows);
  }, [synagogueId, minyanId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(row: Row) {
    if (!row.whatsappUrl) return;
    window.open(row.whatsappUrl, "_blank", "noopener");
    await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        minyanId,
        serviceDate,
        roleKey: row.roleKey,
        congregantId: row.congregantId
      })
    });
    setMessage(`נפתח וואטסאפ ל־${row.name}`);
  }

  if (isLoading) return <p className="gabbai-hint">טוען…</p>;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;

  return (
    <>
      <ServiceDutySubnav synagogueId={synagogueId} active="messages" />
      <p className="gabbai-hint">שליחה ידנית אחד־אחד לתורני השבת הקרובה.</p>
      <label className="mb-3 grid max-w-sm gap-1 text-sm">
        <span>מניין</span>
        <select
          className="h-10 rounded-md border border-border bg-background px-2"
          value={minyanId}
          onChange={(e) => setMinyanId(e.target.value)}
        >
          {minyanim.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      {serviceDate ? (
        <p className="mb-3 text-sm text-muted-foreground">
          {parashaLabel || serviceDate} · {serviceDate}
        </p>
      ) : null}
      <div className="grid gap-3">
        {rows.map((row) => (
          <div key={row.roleKey} className="rounded-md border border-border p-3 text-sm">
            <div className="font-semibold">
              {row.roleLabel}: {row.name}
            </div>
            <pre className="mt-2 whitespace-pre-wrap rounded bg-muted/40 p-2 text-xs">{row.messageText}</pre>
            <div className="mt-2">
              {row.whatsappUrl ? (
                <Button type="button" size="sm" onClick={() => void send(row)}>
                  שלח בוואטסאפ
                </Button>
              ) : (
                <span className="text-muted-foreground">אין טלפון — לא ניתן לשלוח</span>
              )}
            </div>
          </div>
        ))}
        {!rows.length ? <p className="text-muted-foreground">אין שיבוצים עם שם לשבת הקרובה.</p> : null}
      </div>
      {message ? <p className="mt-2 text-sm text-green-700">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </>
  );
}
