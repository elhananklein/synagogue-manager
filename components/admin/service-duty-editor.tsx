"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CongregantThemeFrame } from "@/components/admin/congregant-theme-frame";
import { GabbaiLoadingPanel } from "@/components/admin/gabbai-loading";
import { GabbaiSaveBar } from "@/components/admin/gabbai-save-bar";
import { ServiceDutyDateBar, type ServiceDutyDateOccasion } from "@/components/admin/service-duty-date-bar";
import type { CongregantMinyanOption } from "@/lib/congregant-types";
import type { DutyCongregantOption } from "@/lib/service-duty-api";
import { mapServiceDutyApiError } from "@/lib/service-duty-errors";
import { SERVICE_DUTY_ROLES, type ServiceDutyRoleKey } from "@/lib/service-duty-roles";

type SlotState = {
  roleKey: ServiceDutyRoleKey;
  congregantId: string | null;
  guestName: string;
  guest: boolean;
  locked: boolean;
  notes: string;
  source?: "actual" | "plan" | "none";
};

type Payload = {
  ok: boolean;
  error?: string;
  data?: {
    minyanim: CongregantMinyanOption[];
    minyanId: string;
    congregants: DutyCongregantOption[];
    occasions: ServiceDutyDateOccasion[];
    serviceDate: string;
    civilDate: string;
    hebrewDate: string;
    parashaLabel: string;
    slots: Array<Omit<SlotState, "guest">>;
    saved: boolean;
    warning?: string | null;
  };
};

const GUEST_VALUE = "__guest__";

const SOURCE_LABELS: Record<NonNullable<SlotState["source"]>, string> = {
  actual: "נרשם בפועל",
  plan: "מולא מהתכנון — לא נשמר עדיין",
  none: ""
};

/** שיבוץ מראש (mode="plan") או רישום בפועל (mode="actual") — אותו ממשק, API שונה. */
export function ServiceDutyEditor({ synagogueId, mode }: { synagogueId: string; mode: "plan" | "actual" }) {
  const apiPath = `/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties${mode === "actual" ? "/actual" : ""}`;

  const [minyanim, setMinyanim] = useState<CongregantMinyanOption[]>([]);
  const [minyanId, setMinyanId] = useState("");
  const [serviceDate, setServiceDate] = useState("");
  const [occasions, setOccasions] = useState<ServiceDutyDateOccasion[]>([]);
  const [congregants, setCongregants] = useState<DutyCongregantOption[]>([]);
  const [slots, setSlots] = useState<SlotState[]>([]);
  const [meta, setMeta] = useState({ civilDate: "", hebrewDate: "", parashaLabel: "" });
  const [saved, setSaved] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  // טעינה: בלי מניין/תאריך — השרת בוחר ברירת מחדל.
  const load = useCallback(
    async (nextMinyanId: string, nextDate: string) => {
      setLoading(true);
      setError(null);
      setMessage(null);
      try {
        const params = new URLSearchParams();
        if (nextMinyanId) params.set("minyanId", nextMinyanId);
        if (nextDate) params.set("date", nextDate);
        const response = await fetch(`${apiPath}?${params.toString()}`);
        const payload = (await response.json()) as Payload;
        if (!payload.ok || !payload.data) {
          setError(mapServiceDutyApiError(payload.error));
          return;
        }
        const data = payload.data;
        setMinyanim(data.minyanim);
        setMinyanId(data.minyanId);
        setServiceDate(data.serviceDate);
        setOccasions(data.occasions);
        setCongregants(data.congregants);
        setMeta({ civilDate: data.civilDate, hebrewDate: data.hebrewDate, parashaLabel: data.parashaLabel });
        setSaved(data.saved);
        setWarning(data.warning ? mapServiceDutyApiError(data.warning) : null);
        setSlots(
          data.slots.map((slot) => ({
            ...slot,
            guest: Boolean(slot.guestName),
            notes: slot.notes ?? ""
          }))
        );
        setDirty(false);
      } catch {
        setError("הטעינה נכשלה. נסו שוב.");
      } finally {
        setLoading(false);
      }
    },
    [apiPath]
  );

  useEffect(() => {
    void load("", "");
  }, [load]);

  function confirmLeave() {
    return !dirty || window.confirm("יש שינויים שלא נשמרו. לעבור בלי לשמור?");
  }

  function patchSlot(roleKey: ServiceDutyRoleKey, update: (slot: SlotState) => SlotState) {
    setSlots((prev) => prev.map((slot) => (slot.roleKey === roleKey ? update(slot) : slot)));
    setDirty(true);
    setMessage(null);
  }

  function choose(roleKey: ServiceDutyRoleKey, value: string) {
    patchSlot(roleKey, (slot) => {
      if (value === GUEST_VALUE) return { ...slot, congregantId: null, guest: true, locked: mode === "plan" };
      if (!value) return { ...slot, congregantId: null, guestName: "", guest: false, locked: false };
      return { ...slot, congregantId: value, guestName: "", guest: false, locked: mode === "plan" };
    });
  }

  const byId = useMemo(() => new Map(congregants.map((item) => [item.id, item])), [congregants]);

  function optionsForRole(roleKey: ServiceDutyRoleKey, selectedId: string | null) {
    const prefKey = SERVICE_DUTY_ROLES.find((role) => role.key === roleKey)?.prefKey;
    return congregants.filter((person) => {
      if (person.id === selectedId) return true;
      if (!person.isActive || person.isGuest) return false;
      return showAll || Boolean(prefKey && person.prefs[prefKey]);
    });
  }

  async function save() {
    if (!minyanId || !serviceDate || loading) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(apiPath, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          minyanId,
          serviceDate,
          slots: slots.map((slot) => ({
            roleKey: slot.roleKey,
            congregantId: slot.congregantId,
            guestName: slot.guest ? slot.guestName : "",
            locked: mode === "plan" ? slot.locked : false,
            notes: slot.notes
          }))
        })
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setError(mapServiceDutyApiError(payload.error));
        return;
      }
      setDirty(false);
      setSaved(true);
      setMessage(mode === "plan" ? "השיבוץ נשמר" : "הרישום נשמר");
      // טעינה מחדש כדי שהמקור («נרשם בפועל») יתעדכן.
      if (mode === "actual") {
        await load(minyanId, serviceDate);
        setMessage("הרישום נשמר");
      }
    } catch {
      setError("השמירה נכשלה. נסו שוב.");
    } finally {
      setSaving(false);
    }
  }

  const activeMinyan = minyanim.find((item) => item.id === minyanId) ?? minyanim[0] ?? null;

  if (!loading && !minyanim.length && !error) {
    return <p className="gabbai-hint">אין מניין. הוסיפו מניין בהגדרות בית הכנסת.</p>;
  }

  return (
    <CongregantThemeFrame minyan={activeMinyan}>
      {minyanim.length ? (
        <ServiceDutyDateBar
          minyanim={minyanim}
          minyanId={minyanId}
          onMinyanChange={(next) => {
            if (confirmLeave()) void load(next, serviceDate);
          }}
          occasions={occasions}
          serviceDate={serviceDate}
          onDateChange={(next) => {
            if (confirmLeave()) void load(minyanId, next);
          }}
          civilDate={meta.civilDate}
          hebrewDate={meta.hebrewDate}
        />
      ) : null}

      {warning ? <p className="gabbai-err">{warning}</p> : null}
      {loading ? <GabbaiLoadingPanel title="טוען…" /> : null}

      {!loading && minyanId ? (
        <>
          <p className="aliyah-meta">
            {meta.parashaLabel ? `${meta.parashaLabel} · ` : ""}
            {mode === "plan"
              ? saved
                ? <strong>שיבוץ שמור</strong>
                : "עדיין לא נשמר שיבוץ לשבת הזו"
              : saved
                ? <strong>רישום שמור</strong>
                : "עדיין לא נרשם בפועל — ממולא מהשיבוץ אם יש"}
          </p>
          <label className="duty-role-flags">
            <span>
              <input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} /> הצגת כל
              המתפללים הפעילים (לא רק מי שסומן כמעוניין)
            </span>
          </label>

          {slots.map((slot) => {
            const role = SERVICE_DUTY_ROLES.find((item) => item.key === slot.roleKey)!;
            const selectValue = slot.guest ? GUEST_VALUE : slot.congregantId ?? "";
            const prefKey = role.prefKey;
            return (
              <section key={slot.roleKey} className="duty-role-card">
                <div className="aliyah-slot-head">
                  <h2>{role.label}</h2>
                  {mode === "actual" && slot.source && SOURCE_LABELS[slot.source] ? (
                    <span className="duty-source">{SOURCE_LABELS[slot.source]}</span>
                  ) : null}
                </div>
                <div className="duty-role-row">
                  <select
                    aria-label={role.label}
                    value={selectValue}
                    onChange={(event) => choose(slot.roleKey, event.target.value)}
                  >
                    <option value="">— לא שובץ —</option>
                    {optionsForRole(slot.roleKey, slot.congregantId).map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.displayName}
                        {!person.prefs[prefKey] ? " · לא סומן כמעוניין" : ""}
                        {!person.isActive ? " · לא פעיל" : ""}
                      </option>
                    ))}
                    <option value={GUEST_VALUE}>אורח / שם חופשי…</option>
                  </select>
                  {slot.guest ? (
                    <input
                      type="text"
                      value={slot.guestName}
                      maxLength={120}
                      placeholder="שם האורח"
                      onChange={(event) =>
                        patchSlot(slot.roleKey, (prev) => ({ ...prev, guestName: event.target.value }))
                      }
                    />
                  ) : null}
                </div>
                {mode === "plan" && (slot.congregantId || (slot.guest && slot.guestName.trim())) ? (
                  <div className="duty-role-flags">
                    <label>
                      <input
                        type="checkbox"
                        checked={slot.locked}
                        onChange={(event) =>
                          patchSlot(slot.roleKey, (prev) => ({ ...prev, locked: event.target.checked }))
                        }
                      />
                      נעול — לא יידרס במילוי תקופתי
                    </label>
                  </div>
                ) : null}
                {slot.congregantId && byId.get(slot.congregantId) && !byId.get(slot.congregantId)!.prefs[prefKey] ? (
                  <p className="aliyah-slot-hint aliyah-slot-warn">המתפלל לא סומן כמעוניין בתפקיד הזה.</p>
                ) : null}
              </section>
            );
          })}
        </>
      ) : null}

      <GabbaiSaveBar
        label={mode === "plan" ? "שמירת השיבוץ" : "שמירת הרישום"}
        saving={saving}
        message={message}
        error={error}
        onSave={() => void save()}
      />
    </CongregantThemeFrame>
  );
}
