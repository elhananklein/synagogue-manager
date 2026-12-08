import { MEMORIAL_CELL_COUNT, MEMORIAL_COLS, MEMORIAL_ROWS } from "@/lib/memorial-types";

export function cellRow(index: number) {
  return Math.floor(index / MEMORIAL_COLS);
}

export function cellCol(index: number) {
  return index % MEMORIAL_COLS;
}

export function cellIndex(row: number, col: number) {
  return row * MEMORIAL_COLS + col;
}

export function isValidCellIndex(index: number) {
  return Number.isInteger(index) && index >= 0 && index < MEMORIAL_CELL_COUNT;
}

function neighbors(index: number): number[] {
  const r = cellRow(index);
  const c = cellCol(index);
  const out: number[] = [];
  if (r > 0) out.push(cellIndex(r - 1, c));
  if (r < MEMORIAL_ROWS - 1) out.push(cellIndex(r + 1, c));
  if (c > 0) out.push(cellIndex(r, c - 1));
  if (c < MEMORIAL_COLS - 1) out.push(cellIndex(r, c + 1));
  return out;
}

/** האם קבוצת תאים קשירה בקצה (4-connected) */
export function areCellsConnected(indexes: number[]): boolean {
  const unique = Array.from(new Set(indexes.filter(isValidCellIndex)));
  if (!unique.length) return false;
  if (unique.length === 1) return true;
  const set = new Set(unique);
  const start = unique[0];
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of neighbors(cur)) {
      if (!set.has(n) || seen.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen.size === unique.length;
}

export function normalizeCellIndexes(indexes: number[]): number[] {
  return Array.from(new Set(indexes.filter(isValidCellIndex))).sort((a, b) => a - b);
}

/** האם הבחירה נוגעת בקצה לקבוצה תפוסה (או שאין תפוס — מותר בכל מקום) */
export function touchesOccupied(selection: number[], occupied: Iterable<number>): boolean {
  const occ = occupied instanceof Set ? occupied : new Set(occupied);
  if (!occ.size) return true;
  const sel = normalizeCellIndexes(selection);
  if (!sel.length) return true;
  return sel.some((i) => neighbors(i).some((n) => occ.has(n)));
}

/** בחירה חוקית: קשירה בינה לבין עצמה, וצמודה לקיים אם יש כבר הנצחות */
export function isValidMemorialPlacement(selection: number[], occupied: Iterable<number>): boolean {
  const sel = normalizeCellIndexes(selection);
  if (!sel.length) return true;
  if (!areCellsConnected(sel)) return false;
  return touchesOccupied(sel, occupied);
}

/** האם אפשר להוסיף תא לבחירה קיימת תוך שמירת קשירות (והצמדה לקיים) */
export function canAddCell(selected: number[], candidate: number, occupied?: Iterable<number>): boolean {
  if (!isValidCellIndex(candidate)) return false;
  if (selected.includes(candidate)) return true;
  const occ = occupied ? (occupied instanceof Set ? occupied : new Set(occupied)) : new Set<number>();
  if (occ.has(candidate)) return false;
  if (!selected.length) {
    if (!occ.size) return true;
    return neighbors(candidate).some((n) => occ.has(n));
  }
  return selected.some((s) => neighbors(s).includes(candidate));
}

export function toggleCellSelection(
  selected: number[],
  candidate: number,
  occupied: Iterable<number> = []
): number[] | null {
  if (!isValidCellIndex(candidate)) return null;
  const occ = occupied instanceof Set ? occupied : new Set(occupied);
  if (occ.has(candidate) && !selected.includes(candidate)) return null;
  if (selected.includes(candidate)) {
    const next = selected.filter((i) => i !== candidate);
    if (!next.length) return [];
    return isValidMemorialPlacement(next, occ) ? normalizeCellIndexes(next) : null;
  }
  if (!canAddCell(selected, candidate, occ)) return null;
  const next = normalizeCellIndexes([...selected, candidate]);
  return isValidMemorialPlacement(next, occ) ? next : null;
}

export type MemorialShapePreset = "pairH" | "pairV" | "square2" | "row";

/** הצעות צורה שמתחילות מתא עוגן ופנויות */
export function shapeFromAnchor(
  anchor: number,
  preset: MemorialShapePreset,
  occupied: Set<number>
): number[] | null {
  if (!isValidCellIndex(anchor) || occupied.has(anchor)) return null;
  const r = cellRow(anchor);
  const c = cellCol(anchor);
  let cells: number[] = [];

  if (preset === "pairH") {
    if (c >= MEMORIAL_COLS - 1) return null;
    cells = [anchor, cellIndex(r, c + 1)];
  } else if (preset === "pairV") {
    if (r >= MEMORIAL_ROWS - 1) return null;
    cells = [anchor, cellIndex(r + 1, c)];
  } else if (preset === "square2") {
    if (c >= MEMORIAL_COLS - 1 || r >= MEMORIAL_ROWS - 1) return null;
    cells = [anchor, cellIndex(r, c + 1), cellIndex(r + 1, c), cellIndex(r + 1, c + 1)];
  } else if (preset === "row") {
    cells = Array.from({ length: MEMORIAL_COLS }, (_, col) => cellIndex(r, col));
  }

  if (cells.some((i) => occupied.has(i))) return null;
  const normalized = normalizeCellIndexes(cells);
  if (!areCellsConnected(normalized)) return null;
  if (!touchesOccupied(normalized, occupied)) return null;
  return normalized;
}

/** ממפה רשימת בלוקים לתאי רשת לתצוגה (כל תא → id בלוק) */
export function buildCellOwnerMap(blocks: Array<{ id: string; cellIndexes: number[] }>) {
  const map = new Map<number, string>();
  for (const block of blocks) {
    for (const i of block.cellIndexes) {
      if (isValidCellIndex(i)) map.set(i, block.id);
    }
  }
  return map;
}
