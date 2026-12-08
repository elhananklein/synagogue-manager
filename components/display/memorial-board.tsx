"use client";

import { useMemo } from "react";
import { MEMORIAL_CELL_COUNT, MEMORIAL_COLS, type MemorialRecord } from "@/lib/memorial-types";
import { cellCol, cellRow } from "@/lib/memorial-grid";
import { cn } from "@/lib/utils";

function MemorialCandle({ tall }: { tall?: boolean }) {
  return (
    <span className={cn("memorial-candle", tall && "memorial-candle--tall")} aria-hidden>
      <span className="memorial-candle-flame" />
      <span className="memorial-candle-wick" />
      <span className="memorial-candle-body" />
    </span>
  );
}

function blockStyle(indexes: number[]) {
  const rows = indexes.map(cellRow);
  const cols = indexes.map(cellCol);
  const r0 = Math.min(...rows);
  const r1 = Math.max(...rows);
  const c0 = Math.min(...cols);
  const c1 = Math.max(...cols);
  // מלבן חוסם — גם לצורות L נשאר מסגרת על הטווח
  return {
    gridColumn: `${c0 + 1} / ${c1 + 2}`,
    gridRow: `${r0 + 1} / ${r1 + 2}`
  } as const;
}

function deathLabel(item: MemorialRecord) {
  return item.deathDates.map((d) => d.label).filter(Boolean).join(" · ");
}

export function MemorialBoard({
  items,
  className
}: {
  items: MemorialRecord[];
  className?: string;
  /** נשמר לתאימות קריאות קיימות — אין הדגשת פוקוס */
  highlightId?: string | null;
}) {
  const occupied = useMemo(() => {
    const set = new Set<number>();
    for (const item of items) for (const c of item.cellIndexes) set.add(c);
    return set;
  }, [items]);

  return (
    <div className={cn("memorial-board", className)} dir="rtl">
      <div className="memorial-board-grid" style={{ gridTemplateColumns: `repeat(${MEMORIAL_COLS}, 1fr)` }}>
        {Array.from({ length: MEMORIAL_CELL_COUNT }, (_, index) => (
          <div
            key={`slot-${index}`}
            className={cn("memorial-board-slot", occupied.has(index) && "memorial-board-slot--used")}
          />
        ))}

        {items.map((item) => {
          const tall = item.cellCount >= 4;
          return (
            <article key={item.id} className="memorial-board-block" style={blockStyle(item.cellIndexes)}>
              <MemorialCandle tall={tall} />
              <p className="memorial-board-prefix">{item.inscriptionPrefix || "לע״נ"}</p>
              <p className="memorial-board-names">{item.honoreeNames}</p>
              {item.epithet?.trim() ? <p className="memorial-board-epithet">{item.epithet.trim()}</p> : null}
              {deathLabel(item) ? <p className="memorial-board-dates">{deathLabel(item)}</p> : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}

/** הדמיית בחירה בטופס הזמנה */
export function MemorialPickerGrid({
  selected,
  occupied,
  onToggle
}: {
  selected: number[];
  occupied: number[];
  onToggle: (index: number) => void;
}) {
  const selectedSet = new Set(selected);
  const occupiedSet = new Set(occupied);
  return (
    <div className="memorial-picker-grid" style={{ gridTemplateColumns: `repeat(${MEMORIAL_COLS}, 1fr)` }}>
      {Array.from({ length: MEMORIAL_CELL_COUNT }, (_, index) => {
        const isOcc = occupiedSet.has(index);
        const isSel = selectedSet.has(index);
        return (
          <button
            key={index}
            type="button"
            disabled={isOcc}
            className={cn(
              "memorial-picker-cell",
              isSel && "memorial-picker-cell--selected",
              isOcc && "memorial-picker-cell--occupied"
            )}
            onClick={() => onToggle(index)}
            aria-pressed={isSel}
          >
            {isSel ? "✓" : isOcc ? "—" : ""}
          </button>
        );
      })}
    </div>
  );
}
