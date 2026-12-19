"use client";

import { GabbaiMinyanSwitch } from "@/components/admin/gabbai-minyan-switch";
import type { CongregantMinyanOption } from "@/lib/congregant-types";

export type ServiceDutyDateOccasion = { iso: string; label: string };

/** בחירת מניין + שבת (עם הקודם/הבא) — משותף לדפי התורנויות. */
export function ServiceDutyDateBar({
  minyanim,
  minyanId,
  onMinyanChange,
  occasions,
  serviceDate,
  onDateChange,
  civilDate,
  hebrewDate
}: {
  minyanim: CongregantMinyanOption[];
  minyanId: string;
  onMinyanChange: (minyanId: string) => void;
  occasions: ServiceDutyDateOccasion[];
  serviceDate: string;
  onDateChange: (iso: string) => void;
  civilDate?: string;
  hebrewDate?: string;
}) {
  const minyanIndex = Math.max(0, minyanim.findIndex((item) => item.id === minyanId));
  const occasionIndex = occasions.findIndex((item) => item.iso === serviceDate);

  return (
    <>
      <GabbaiMinyanSwitch
        names={minyanim.map((item) => item.name)}
        index={minyanIndex}
        onChange={(index) => {
          const next = minyanim[index];
          if (next) onMinyanChange(next.id);
        }}
      />
      <div className="aliyah-toolbar">
        <div className="aliyah-date-row">
          <label className="congregant-field aliyah-occasion-field">
            <span>שבת</span>
            <select value={serviceDate} onChange={(event) => onDateChange(event.target.value)}>
              {occasions.map((option) => (
                <option key={option.iso} value={option.iso}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="aliyah-week-btn"
            disabled={occasionIndex <= 0}
            onClick={() => occasionIndex > 0 && onDateChange(occasions[occasionIndex - 1]!.iso)}
          >
            הקודמת
          </button>
          <button
            type="button"
            className="aliyah-week-btn"
            disabled={occasionIndex < 0 || occasionIndex >= occasions.length - 1}
            onClick={() => occasionIndex >= 0 && occasionIndex < occasions.length - 1 && onDateChange(occasions[occasionIndex + 1]!.iso)}
          >
            הבאה
          </button>
        </div>
        {civilDate ? (
          <p className="aliyah-date-under">
            {civilDate}
            {hebrewDate ? ` · ${hebrewDate}` : ""}
          </p>
        ) : null}
      </div>
    </>
  );
}
