"use client";

import { use } from "react";
import { useEffect, useState } from "react";
import { ServiceDutySubnav } from "@/components/admin/service-duty-subnav";
import { Button } from "@/components/ui/button";
import { useGabbaiWorkspace } from "@/lib/gabbai-workspace";

export default function DutiesReportPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = use(params);
  const { minyanim, isLoading, error: loadError } = useGabbaiWorkspace(synagogueId);
  const [minyanId, setMinyanId] = useState("");
  const [weeks, setWeeks] = useState(2);
  const [pastWeeks, setPastWeeks] = useState(4);

  useEffect(() => {
    if (!minyanId && minyanim[0]?.id) setMinyanId(minyanim[0].id);
  }, [minyanim, minyanId]);

  if (isLoading) return <p className="gabbai-hint">טוען…</p>;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;

  const href = `/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/report/print?minyanId=${encodeURIComponent(minyanId)}&weeks=${weeks}&past=${pastWeeks}`;

  return (
    <>
      <h1 className="gabbai-page-title">תורנויות — דוח שבת</h1>
      <ServiceDutySubnav synagogueId={synagogueId} active="report" />
      <p className="gabbai-hint">
        דוח מלא להדפסה: חיובים לשבתות הקרובות, תורי עליות וחזנות, וסיכום השבתות האחרונות.
      </p>
      <div className="grid max-w-md gap-3">
        <label className="grid gap-1 text-sm">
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
        <label className="grid gap-1 text-sm">
          <span>שבתות קרובות</span>
          <input
            type="number"
            min={1}
            max={8}
            className="h-10 rounded-md border border-border bg-background px-3"
            value={weeks}
            onChange={(e) => setWeeks(Number(e.target.value) || 2)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>סיכום שבתות אחרונות</span>
          <input
            type="number"
            min={0}
            max={8}
            className="h-10 rounded-md border border-border bg-background px-3"
            value={pastWeeks}
            onChange={(e) => setPastWeeks(Number(e.target.value) || 0)}
          />
        </label>
        <Button type="button" asChild disabled={!minyanId}>
          <a href={href} target="_blank" rel="noreferrer">
            הפק דוח להדפסה
          </a>
        </Button>
      </div>
    </>
  );
}
