"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ServiceDutyRoleEditors } from "@/components/admin/service-duty-role-editors";
import { ServiceDutySubnav } from "@/components/admin/service-duty-subnav";
import { Button } from "@/components/ui/button";
import { defaultAliyahServiceDate, jerusalemTodayIso, listAliyahOccasionOptions } from "@/lib/aliyah-slots";
import type { CongregantRecord } from "@/lib/congregant-types";
import type { ServiceDutySlot } from "@/lib/service-duty-db";
import { EMPTY_SERVICE_DUTY_PREFS, SERVICE_DUTY_ROLE_KEYS, type ServiceDutyPrefs } from "@/lib/service-duty-roles";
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

export function ServiceDutiesAssignPanel({ synagogueId }: { synagogueId: string }) {
  const { minyanim, isLoading, error: loadError } = useGabbaiWorkspace(synagogueId);
  const [minyanId, setMinyanId] = useState("");
  const [serviceDate, setServiceDate] = useState(defaultAliyahServiceDate(jerusalemTodayIso()));
  const [slots, setSlots] = useState<ServiceDutySlot[]>(emptySlots);
  const [congregants, setCongregants] = useState<CongregantRecord[]>([]);
  const [prefs, setPrefs] = useState<Record<string, ServiceDutyPrefs>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!minyanId && minyanim[0]?.id) setMinyanId(minyanim[0].id);
  }, [minyanim, minyanId]);

  const occasions = useMemo(() => listAliyahOccasionOptions(jerusalemTodayIso(), 120), []);

  const load = useCallback(async () => {
    if (!minyanId || !serviceDate) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties?minyanId=${encodeURIComponent(minyanId)}&date=${serviceDate}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: {
          plan: { slots: ServiceDutySlot[] };
          congregants: CongregantRecord[];
          prefs: Record<string, ServiceDutyPrefs>;
        };
      };
      if (!data.ok || !data.data) {
        setError(
          data.error === "missing_service_duty_tables"
            ? "חסרות טבלאות — הריצו service-duties-migration.sql"
            : data.error || "שגיאה בטעינה"
        );
        return;
      }
      setSlots(data.data.plan.slots?.length ? data.data.plan.slots : emptySlots());
      setCongregants(data.data.congregants);
      setPrefs(data.data.prefs ?? {});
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
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minyanId, serviceDate, slots })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setError(data.error || "שמירה נכשלה");
        return;
      }
      setMessage("השיבוץ נשמר");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <p className="gabbai-hint">טוען…</p>;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;

  return (
    <>
      <ServiceDutySubnav synagogueId={synagogueId} active="assign" />
      <p className="gabbai-hint">שיבוץ חזנים, בעל קורא ואנעים זמירות לשבת נבחרת.</p>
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
          <span>שבת / יום קריאה</span>
          <select
            className="h-10 rounded-md border border-border bg-background px-2"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
          >
            {occasions.map((o) => (
              <option key={o.iso} value={o.iso}>
                {o.label} ({o.iso})
              </option>
            ))}
          </select>
        </label>
      </div>

      <ServiceDutyRoleEditors
        slots={slots}
        congregants={congregants}
        prefs={Object.fromEntries(
          Object.entries(prefs).map(([id, p]) => [id, { ...EMPTY_SERVICE_DUTY_PREFS, ...p }])
        )}
        onChange={setSlots}
        showLocked
      />

      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => void save()}>
          שמירת שיבוץ
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}>
          רענון
        </Button>
      </div>
      {message ? <p className="mt-2 text-sm text-green-700">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </>
  );
}
