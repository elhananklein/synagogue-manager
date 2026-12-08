"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MemorialBoard, MemorialPickerGrid } from "@/components/display/memorial-board";
import { MemorialDualDate, type DualDateValue } from "@/components/memorial/memorial-dual-date";
import { Button } from "@/components/ui/button";
import { shapeFromAnchor, toggleCellSelection, type MemorialShapePreset } from "@/lib/memorial-grid";
import {
  computeMemorialTotal,
  daysInclusive,
  MEMORIAL_CELL_COUNT,
  MEMORIAL_EPITHET_MAX,
  MEMORIAL_TEMPLATES,
  memorialStatusPath,
  type MemorialRecord
} from "@/lib/memorial-types";

const EMPTY_DATE: DualDateValue = {
  gregorianDate: "",
  hebrewDay: 0,
  hebrewMonth: 0,
  hebrewYear: 0,
  label: ""
};

export function MemorialOrderForm({ synagogueId, synagogueName }: { synagogueId: string; synagogueName: string }) {
  const router = useRouter();
  const [fromDate, setFromDate] = useState<DualDateValue>({ ...EMPTY_DATE });
  const [untilDate, setUntilDate] = useState<DualDateValue>({ ...EMPTY_DATE });
  const [templateKey, setTemplateKey] = useState<(typeof MEMORIAL_TEMPLATES)[number]["key"]>("leun");
  const [honoreeNames, setHonoreeNames] = useState("");
  const [epithet, setEpithet] = useState("");
  const [deathDate, setDeathDate] = useState<DualDateValue>({ ...EMPTY_DATE });
  const [selected, setSelected] = useState<number[]>([]);
  const [occupied, setOccupied] = useState<number[]>([]);
  const [pricePerDay, setPricePerDay] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [freeCount, setFreeCount] = useState(MEMORIAL_CELL_COUNT);
  const [fullPreview, setFullPreview] = useState(false);
  const [requesterName, setRequesterName] = useState("");
  const [requesterPhone, setRequesterPhone] = useState("");
  const [requesterEmail, setRequesterEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [website, setWebsite] = useState("");

  const prefix = MEMORIAL_TEMPLATES.find((t) => t.key === templateKey)?.prefix ?? "לע״נ";
  const days = fromDate.gregorianDate && untilDate.gregorianDate
    ? daysInclusive(fromDate.gregorianDate, untilDate.gregorianDate)
    : 0;
  const total = computeMemorialTotal(pricePerDay, selected.length, days);

  const loadAvailability = useCallback(async () => {
    if (!fromDate.gregorianDate || !untilDate.gregorianDate || untilDate.gregorianDate < fromDate.gregorianDate) {
      setOccupied([]);
      return;
    }
    const res = await fetch(
      `/api/memorial/${encodeURIComponent(synagogueId)}/availability?from=${fromDate.gregorianDate}&until=${untilDate.gregorianDate}`
    );
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      data?: {
        occupiedCells: number[];
        pricePerCellPerDay: number;
        enabled: boolean;
        freeCellCount: number;
      };
    };
    if (!data.ok || !data.data) {
      setError(data.error === "missing_memorial_tables" ? "חסרות טבלאות במסד — הריצו את המיגרציה." : "לא ניתן לטעון זמינות.");
      return;
    }
    setOccupied(data.data.occupiedCells);
    setPricePerDay(data.data.pricePerCellPerDay);
    setEnabled(data.data.enabled);
    setFreeCount(data.data.freeCellCount);
    setSelected((prev) => prev.filter((i) => !data.data!.occupiedCells.includes(i)));
    setError(null);
  }, [synagogueId, fromDate.gregorianDate, untilDate.gregorianDate]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  function onToggle(index: number) {
    if (occupied.includes(index) && !selected.includes(index)) return;
    const next = toggleCellSelection(selected, index, occupied);
    if (next == null) {
      setError(
        occupied.length
          ? "יש לבחור משבצות סמוכות זו לזו וצמודות להנצחות שכבר על הלוח."
          : "אפשר לבחור רק משבצות סמוכות."
      );
      return;
    }
    setError(null);
    setSelected(next);
  }

  function applyShape(preset: MemorialShapePreset) {
    const occ = new Set(occupied);
    for (let anchor = 0; anchor < MEMORIAL_CELL_COUNT; anchor++) {
      const shape = shapeFromAnchor(anchor, preset, occ);
      if (shape) {
        setSelected(shape);
        setError(null);
        return;
      }
    }
    setError(
      occupied.length
        ? "אין מקום פנוי לצורה הזו בצמוד להנצחות הקיימות."
        : "אין מקום פנוי לצורה הזו בטווח התאריכים."
    );
  }

  const previewItem: MemorialRecord | null = useMemo(() => {
    if (!selected.length || !honoreeNames.trim()) return null;
    return {
      id: "preview",
      synagogueId,
      status: "pending",
      displayFrom: fromDate.gregorianDate || "",
      displayUntil: untilDate.gregorianDate || "",
      honoreeNames: honoreeNames.trim(),
      epithet: epithet.trim().slice(0, MEMORIAL_EPITHET_MAX),
      deathDates: deathDate.label ? [{ label: deathDate.label, gregorianDate: deathDate.gregorianDate }] : [],
      cellIndexes: selected,
      cellCount: selected.length,
      daysCount: days,
      unitPrice: pricePerDay,
      totalPrice: total,
      inscriptionPrefix: prefix,
      templateKey,
      requesterName: "",
      requesterPhone: "",
      requesterEmail: "",
      notes: "",
      createdAt: "",
      approvedAt: null,
      activatedAt: null,
      approvedBy: null
    };
  }, [
    selected,
    honoreeNames,
    epithet,
    synagogueId,
    fromDate.gregorianDate,
    untilDate.gregorianDate,
    deathDate,
    days,
    pricePerDay,
    total,
    prefix,
    templateKey
  ]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/memorial/${encodeURIComponent(synagogueId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          website,
          displayFrom: fromDate.gregorianDate,
          displayUntil: untilDate.gregorianDate,
          honoreeNames,
          epithet: epithet.trim().slice(0, MEMORIAL_EPITHET_MAX),
          deathDates: deathDate.label
            ? [
                {
                  label: deathDate.label,
                  gregorianDate: deathDate.gregorianDate,
                  hebrewDay: deathDate.hebrewDay,
                  hebrewMonth: deathDate.hebrewMonth,
                  hebrewYear: deathDate.hebrewYear
                }
              ]
            : [],
          cellIndexes: selected,
          inscriptionPrefix: prefix,
          templateKey,
          requesterName,
          requesterPhone,
          requesterEmail
        })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; data?: { id: string } };
      if (!data.ok || !data.data?.id) {
        const map: Record<string, string> = {
          invalid_dates: "בדקו את טווח התאריכים.",
          missing_names: "יש להזין שם נפטר.",
          invalid_cells: "בחרו משבצות סמוכות.",
          not_adjacent: "יש לבחור משבצות הצמודות להנצחות שכבר על הלוח בטווח זה.",
          cells_occupied: "חלק מהמשבצות כבר תפוסות — רעננו ובחרו שוב.",
          orders_disabled: "הזמנת הנצחות אינה פתוחה כרגע.",
          missing_memorial_tables: "חסרות טבלאות במסד."
        };
        setError(map[data.error ?? ""] || "השמירה נכשלה.");
        return;
      }
      router.push(memorialStatusPath(synagogueId, data.data.id));
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) {
    return <p className="text-muted-foreground">הזמנת הנצחות אינה פתוחה כרגע בבית הכנסת.</p>;
  }

  return (
    <div className="grid gap-6">
      <p className="text-muted-foreground">הזמנת הנצחה בלוח של {synagogueName}</p>

      <MemorialDualDate label="מתאריך הצגה" value={fromDate} onChange={setFromDate} />
      <MemorialDualDate label="עד תאריך הצגה" value={untilDate} onChange={setUntilDate} />
      {fromDate.gregorianDate && untilDate.gregorianDate ? (
        <p className="text-sm text-muted-foreground">
          {days} ימים · {freeCount}/{MEMORIAL_CELL_COUNT} משבצות פנויות בטווח
        </p>
      ) : null}

      <div className="grid gap-2">
        <label className="text-sm font-medium">תבנית</label>
        <div className="flex flex-wrap gap-2">
          {MEMORIAL_TEMPLATES.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`rounded-md border px-3 py-1.5 text-sm ${templateKey === t.key ? "bg-muted font-semibold" : ""}`}
              onClick={() => setTemplateKey(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <label className="grid gap-1 text-sm">
        <span className="font-medium">שם הנפטר / הנפטרים</span>
        <input
          className="h-10 rounded-md border border-border bg-background px-3"
          value={honoreeNames}
          onChange={(e) => setHonoreeNames(e.target.value)}
          placeholder="לדוגמה: פלוני בן אלמוני"
        />
      </label>

      <label className="grid gap-1 text-sm">
        <span className="font-medium">
          כיתוב קצר (אופציונלי) · {epithet.length}/{MEMORIAL_EPITHET_MAX}
        </span>
        <input
          className="h-10 rounded-md border border-border bg-background px-3"
          value={epithet}
          maxLength={MEMORIAL_EPITHET_MAX}
          onChange={(e) => setEpithet(e.target.value.slice(0, MEMORIAL_EPITHET_MAX))}
          placeholder='לדוגמה: איש רוח וספר'
        />
      </label>

      <MemorialDualDate label="תאריך פטירה" value={deathDate} onChange={setDeathDate} />

      <div className="grid gap-2">
        <p className="text-sm font-medium">בחירת משבצות (סמוכות)</p>
        {occupied.length ? (
          <p className="text-xs text-muted-foreground">
            בטווח הזה כבר יש הנצחות — יש לבחור משבצות הצמודות אליהן, בלי להשאיר חורים.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => applyShape("pairH")}>
            זוג אופקי
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => applyShape("pairV")}>
            זוג אנכי
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => applyShape("square2")}>
            ריבוע 2×2
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => applyShape("row")}>
            שורה
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setSelected([])}>
            נקה
          </Button>
        </div>
        <MemorialPickerGrid selected={selected} occupied={occupied} onToggle={onToggle} />
      </div>

      {previewItem ? (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">תצוגה מקדימה</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setFullPreview((v) => !v)}>
              {fullPreview ? "תצוגה רגילה" : "מסך מלא קטן"}
            </Button>
          </div>
          <div className={fullPreview ? "memorial-preview-frame h-[50vh] max-w-none" : "memorial-preview-frame"}>
            <MemorialBoard items={[previewItem]} highlightId="preview" />
          </div>
        </div>
      ) : null}

      <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
        <p>
          מחיר סופי: <strong>{total.toLocaleString("he-IL")} ₪</strong>
          {selected.length && days
            ? ` (${pricePerDay} × ${selected.length} משבצות × ${days} ימים)`
            : ""}
        </p>
        <p className="mt-1 text-muted-foreground">יש להסדיר את התשלום מול הגבאי.</p>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">
          <span>שמכם</span>
          <input
            className="h-10 rounded-md border border-border bg-background px-3"
            value={requesterName}
            onChange={(e) => setRequesterName(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>טלפון</span>
          <input
            className="h-10 rounded-md border border-border bg-background px-3"
            value={requesterPhone}
            onChange={(e) => setRequesterPhone(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span>מייל</span>
          <input
            className="h-10 rounded-md border border-border bg-background px-3"
            value={requesterEmail}
            onChange={(e) => setRequesterEmail(e.target.value)}
          />
        </label>
      </div>

      <input
        className="hidden"
        tabIndex={-1}
        autoComplete="off"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        aria-hidden
      />

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <Button
        type="button"
        disabled={busy || !selected.length || !honoreeNames.trim() || !fromDate.gregorianDate || !untilDate.gregorianDate}
        onClick={() => void submit()}
      >
        {busy ? "שומר…" : "שמירה"}
      </Button>
    </div>
  );
}
