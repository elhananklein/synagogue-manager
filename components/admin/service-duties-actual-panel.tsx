"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ServiceDutyRoleEditors } from "@/components/admin/service-duty-role-editors";
import { ServiceDutySubnav } from "@/components/admin/service-duty-subnav";
import { Button } from "@/components/ui/button";
import { defaultAliyahServiceDate, jerusalemTodayIso, listAliyahOccasionOptions } from "@/lib/aliyah-slots";
import type { CongregantRecord } from "@/lib/congregant-types";
import type { ServiceDutySlot } from "@/lib/service-duty-db";
import { SERVICE_DUTY_ROLE_KEYS } from "@/lib/service-duty-roles";
import { useGabbaiWorkspace } from "@/lib/gabbai-workspace";

function emptySlots(): ServiceDutySlot[] {
  return SERVICE_DUTY_ROLE_KEYS.map((roleKey) => ({
    roleKey,
    congregantId: null,
    guestName: "",
    locked: false,
    notes: ""
  }));
}

export function ServiceDutiesActualPanel({ synagogueId }: { synagogueId: string }) {
  const { minyanim, isLoading, error: loadError } = useGabbaiWorkspace(synagogueId);
  const [minyanId, setMinyanId] = useState("");
  const [serviceDate, setServiceDate] = useState(defaultAliyahServiceDate(jerusalemTodayIso()));
  const [slots, setSlots] = useState<ServiceDutySlot[]>(emptySlots);
  const [congregants, setCongregants] = useState<CongregantRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const occasions = useMemo(() => listAliyahOccasionOptions(jerusalemTodayIso(), 120), []);

  useEffect(() => {
    if (!minyanId && minyanim[0]?.id) setMinyanId(minyanim[0].id);
  }, [minyanim, minyanId]);

  const load = useCallback(async () => {
    if (!minyanId || !serviceDate) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/actual?minyanId=${encodeURIComponent(minyanId)}&date=${serviceDate}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: {
          actuals: Array<{ roleKey: string; congregantId: string | null; guestName: string }>;
          plan: { slots: ServiceDutySlot[] };
          congregants: CongregantRecord[];
        };
      };
      if (!data.ok || !data.data) {
        setError(data.error || "שגיאה בטעינה");
        return;
      }
      const fromActual = new Map(data.data.actuals.map((a) => [a.roleKey, a]));
      const next = emptySlots().map((s) => {
        const a = fromActual.get(s.roleKey);
        if (a && (a.congregantId || a.guestName)) {
          return { ...s, congregantId: a.congregantId, guestName: a.guestName };
        }
        const p = data.data!.plan.slots.find((x) => x.roleKey === s.roleKey);
        return p ? { ...s, congregantId: p.congregantId, guestName: p.guestName } : s;
      });
      setSlots(next);
      setCongregants(data.data.congregants);
    } finally {
      setBusy(false);
    }
  }, [synagogueId, minyanId, serviceDate]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/actual`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          minyanId,
          serviceDate,
          slots: slots.map((s) => ({
            roleKey: s.roleKey,
            congregantId: s.congregantId,
            guestName: s.guestName
          }))
        })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setError(data.error || "שמירה נכשלה");
        return;
      }
      setMessage("הרישום בפועל נשמר — ישמש להמלצות תור בעתיד");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <p className="gabbai-hint">טוען…</p>;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;

  return (
    <>
      <ServiceDutySubnav synagogueId={synagogueId} active="actual" />
      <p className="gabbai-hint">מי באמת שימש בשבת — מתמלא מראש מהתכנון.</p>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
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
          <span>תאריך</span>
          <select
            className="h-10 rounded-md border border-border bg-background px-2"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
          >
            {occasions.map((o) => (
              <option key={o.iso} value={o.iso}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ServiceDutyRoleEditors
        slots={slots}
        congregants={congregants}
        prefs={{}}
        onChange={setSlots}
      />
      <div className="mt-4">
        <Button type="button" disabled={busy} onClick={() => void save()}>
          שמירת רישום בפועל
        </Button>
      </div>
      {message ? <p className="mt-2 text-sm text-green-700">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </>
  );
}
