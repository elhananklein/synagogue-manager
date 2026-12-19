"use client";

import { useEffect, useMemo, useState } from "react";
import { ServiceDutySubnav } from "@/components/admin/service-duty-subnav";
import { Button } from "@/components/ui/button";
import { addDaysIso, jerusalemTodayIso } from "@/lib/aliyah-slots";
import { gregorianToHebrew, hebrewMonthsForYear, hebrewYearLetters } from "@/lib/hebrew-civil-date";
import { SERVICE_DUTY_ROLES, type ServiceDutyRoleKey } from "@/lib/service-duty-roles";
import { useGabbaiWorkspace } from "@/lib/gabbai-workspace";
import { congregantDisplayName, type CongregantRecord } from "@/lib/congregant-types";

export function ServiceDutiesBulkPanel({ synagogueId }: { synagogueId: string }) {
  const { minyanim, isLoading, error: loadError } = useGabbaiWorkspace(synagogueId);
  const [minyanId, setMinyanId] = useState("");
  const [roleKey, setRoleKey] = useState<ServiceDutyRoleKey>("baal_koreh");
  const [rangeKind, setRangeKind] = useState<"year" | "month">("month");
  const [mode, setMode] = useState<"fixed" | "rotate">("fixed");
  const [congregantId, setCongregantId] = useState("");
  const [congregants, setCongregants] = useState<CongregantRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = jerusalemTodayIso();
  const todayH = gregorianToHebrew(today, false);
  const [hebYear, setHebYear] = useState(todayH?.year ?? 5786);
  const [hebMonth, setHebMonth] = useState(todayH?.month ?? 1);
  const months = useMemo(() => hebrewMonthsForYear(hebYear), [hebYear]);

  useEffect(() => {
    if (!minyanId && minyanim[0]?.id) setMinyanId(minyanim[0].id);
  }, [minyanim, minyanId]);

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/congregants`, {
        cache: "no-store"
      });
      const data = (await res.json()) as { ok?: boolean; data?: { congregants?: CongregantRecord[] } };
      if (data.ok && data.data?.congregants) {
        setCongregants(data.data.congregants.filter((c) => c.isActive && !c.isGuest));
      }
    })();
  }, [synagogueId]);

  function rangeIso(): { from: string; until: string } | null {
    // קירוב: שנה עברית ≈ 12–13 חודשים מניסן; חודש = ~30 יום סביב אמצע
    if (!todayH) return { from: today, until: addDaysIso(today, 30) };
    if (rangeKind === "year") {
      return { from: today, until: addDaysIso(today, 380) };
    }
    return { from: today, until: addDaysIso(today, 35) };
  }

  async function run() {
    const range = rangeIso();
    if (!range || !minyanId) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          minyanId,
          roleKey,
          from: range.from,
          until: range.until,
          mode,
          congregantId: mode === "fixed" ? congregantId : null
        })
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: { updated: number; skippedLocked: number; dates: number };
      };
      if (!data.ok || !data.data) {
        const map: Record<string, string> = {
          no_candidates: "אין מועמדים מסומנים לתפקיד — סמנו ברשימת המתפללים.",
          no_dates: "אין שבתות בטווח.",
          missing_congregant: "בחרו מתפלל."
        };
        setError(map[data.error ?? ""] || data.error || "המילוי נכשל");
        return;
      }
      setMessage(
        `עודכנו ${data.data.updated} שבתות` +
          (data.data.skippedLocked ? ` (דולגו ${data.data.skippedLocked} נעולים)` : "")
      );
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <p className="gabbai-hint">טוען…</p>;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;

  return (
    <>
      <ServiceDutySubnav synagogueId={synagogueId} active="bulk" />
      <p className="gabbai-hint">מילוי מראש לחודש / שנה — לא דורס שיבוצים נעולים.</p>
      <div className="grid max-w-xl gap-3">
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
          <span>תפקיד</span>
          <select
            className="h-10 rounded-md border border-border bg-background px-2"
            value={roleKey}
            onChange={(e) => setRoleKey(e.target.value as ServiceDutyRoleKey)}
          >
            {SERVICE_DUTY_ROLES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span>טווח</span>
          <select
            className="h-10 rounded-md border border-border bg-background px-2"
            value={rangeKind}
            onChange={(e) => setRangeKind(e.target.value as "year" | "month")}
          >
            <option value="month">
              חודש קרוב ({months.find((m) => m.month === hebMonth)?.label ?? ""} {hebrewYearLetters(hebYear)})
            </option>
            <option value="year">שנה קרובה (~{hebrewYearLetters(hebYear)})</option>
          </select>
        </label>
        <fieldset className="grid gap-2 text-sm">
          <legend className="font-medium">אופן מילוי</legend>
          <label className="inline-flex items-center gap-2">
            <input type="radio" checked={mode === "fixed"} onChange={() => setMode("fixed")} />
            אותו אדם לכל השבתות
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="radio" checked={mode === "rotate"} onChange={() => setMode("rotate")} />
            רוטציה אוטומטית לפי התור
          </label>
        </fieldset>
        {mode === "fixed" ? (
          <label className="grid gap-1 text-sm">
            <span>מתפלל</span>
            <select
              className="h-10 rounded-md border border-border bg-background px-2"
              value={congregantId}
              onChange={(e) => setCongregantId(e.target.value)}
            >
              <option value="">בחרו…</option>
              {congregants.map((c) => (
                <option key={c.id} value={c.id}>
                  {congregantDisplayName(c)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Button type="button" disabled={busy || (mode === "fixed" && !congregantId)} onClick={() => void run()}>
          מילוי תקופתי
        </Button>
        {message ? <p className="text-sm text-green-700">{message}</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    </>
  );
}
