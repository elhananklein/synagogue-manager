export const MEMORIAL_COLS = 4;
export const MEMORIAL_ROWS = 3;
export const MEMORIAL_CELL_COUNT = MEMORIAL_COLS * MEMORIAL_ROWS; // 12
/** כיתוב קצר אופציונלי מתחת לשם (למשל «איש רוח וספר») */
export const MEMORIAL_EPITHET_MAX = 20;

export type MemorialStatus = "pending" | "awaiting_payment" | "active" | "rejected" | "cancelled";

export type MemorialDeathDate = {
  gregorianDate?: string;
  hebrewDay?: number;
  hebrewMonth?: number;
  hebrewYear?: number;
  label: string;
};

export type MemorialRecord = {
  id: string;
  synagogueId: string;
  status: MemorialStatus;
  displayFrom: string;
  displayUntil: string;
  honoreeNames: string;
  epithet: string;
  deathDates: MemorialDeathDate[];
  cellIndexes: number[];
  cellCount: number;
  daysCount: number;
  unitPrice: number;
  totalPrice: number;
  inscriptionPrefix: string;
  templateKey: string | null;
  requesterName: string;
  requesterPhone: string;
  requesterEmail: string;
  notes: string;
  createdAt: string;
  approvedAt: string | null;
  activatedAt: string | null;
  approvedBy: string | null;
};

export type MemorialSettings = {
  synagogueId: string;
  pricePerCellPerDay: number;
  enabled: boolean;
  updatedAt: string;
};

export type MemorialTemplateKey = "leiluy" | "leun" | "single" | "couple" | "family";

export const MEMORIAL_TEMPLATES: Array<{
  key: MemorialTemplateKey;
  label: string;
  prefix: string;
}> = [
  { key: "leun", label: "לע״נ", prefix: "לע״נ" },
  { key: "leiluy", label: "לעילוי נשמת", prefix: "לעילוי נשמת" },
  { key: "single", label: "יחיד", prefix: "לע״נ" },
  { key: "couple", label: "זוג", prefix: "לע״נ" },
  { key: "family", label: "משפחה", prefix: "לע״נ" }
];

/** סטטוסים שתופסים משבצות בטווח התאריכים */
export const MEMORIAL_OCCUPYING_STATUSES: MemorialStatus[] = ["pending", "awaiting_payment", "active"];

export function memorialPublicPath(synagogueId: string) {
  return `/memorial/${encodeURIComponent(synagogueId)}`;
}

export function memorialStatusPath(synagogueId: string, memorialId: string) {
  return `/memorial/${encodeURIComponent(synagogueId)}/${encodeURIComponent(memorialId)}`;
}

export function daysInclusive(fromIso: string, untilIso: string): number {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${untilIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86400000) + 1;
}

export function computeMemorialTotal(unitPrice: number, cellCount: number, daysCount: number) {
  const u = Number(unitPrice) || 0;
  const c = Math.max(0, Math.floor(cellCount));
  const d = Math.max(0, Math.floor(daysCount));
  return Math.round(u * c * d * 100) / 100;
}
