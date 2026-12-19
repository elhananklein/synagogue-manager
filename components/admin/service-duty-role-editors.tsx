"use client";

import { SERVICE_DUTY_ROLES, type ServiceDutyPrefs, type ServiceDutyRoleKey } from "@/lib/service-duty-roles";
import { congregantDisplayName, type CongregantRecord } from "@/lib/congregant-types";
import type { ServiceDutySlot } from "@/lib/service-duty-db";

function candidates(
  roleKey: ServiceDutyRoleKey,
  congregants: CongregantRecord[],
  prefs: Record<string, ServiceDutyPrefs>
) {
  const prefKey = SERVICE_DUTY_ROLES.find((r) => r.key === roleKey)?.prefKey;
  if (!prefKey) return congregants;
  return congregants.filter((c) => prefs[c.id]?.[prefKey]);
}

export function ServiceDutyRoleEditors({
  slots,
  congregants,
  prefs,
  onChange,
  showLocked
}: {
  slots: ServiceDutySlot[];
  congregants: CongregantRecord[];
  prefs: Record<string, ServiceDutyPrefs>;
  onChange: (next: ServiceDutySlot[]) => void;
  showLocked?: boolean;
}) {
  function update(roleKey: ServiceDutyRoleKey, patch: Partial<ServiceDutySlot>) {
    onChange(slots.map((s) => (s.roleKey === roleKey ? { ...s, ...patch } : s)));
  }

  return (
    <div className="grid gap-3">
      {SERVICE_DUTY_ROLES.map((role) => {
        const slot = slots.find((s) => s.roleKey === role.key) ?? {
          roleKey: role.key,
          congregantId: null,
          guestName: "",
          locked: false,
          notes: ""
        };
        const pool = candidates(role.key, congregants, prefs);
        return (
          <div key={role.key} className="rounded-md border border-border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{role.label}</p>
              {showLocked ? (
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={slot.locked}
                    onChange={(e) => update(role.key, { locked: e.target.checked })}
                  />
                  נעול למילוי תקופתי
                </label>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                <span>מתפלל</span>
                <select
                  className="h-10 rounded-md border border-border bg-background px-2"
                  value={slot.congregantId ?? ""}
                  onChange={(e) =>
                    update(role.key, {
                      congregantId: e.target.value || null,
                      guestName: e.target.value ? "" : slot.guestName
                    })
                  }
                >
                  <option value="">— לא שובץ —</option>
                  {pool.map((c) => (
                    <option key={c.id} value={c.id}>
                      {congregantDisplayName(c)}
                    </option>
                  ))}
                  {slot.congregantId && !pool.some((c) => c.id === slot.congregantId) ? (
                    <option value={slot.congregantId}>
                      {congregantDisplayName(congregants.find((c) => c.id === slot.congregantId)!)}
                    </option>
                  ) : null}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                <span>או אורח (טקסט)</span>
                <input
                  className="h-10 rounded-md border border-border bg-background px-3"
                  value={slot.guestName}
                  disabled={Boolean(slot.congregantId)}
                  onChange={(e) => update(role.key, { guestName: e.target.value, congregantId: null })}
                  placeholder="שם אורח"
                />
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );
}
