import { NextResponse } from "next/server";
import { isValidMemorialPlacement, normalizeCellIndexes } from "@/lib/memorial-grid";
import {
  createMemorial,
  expireStaleMemorials,
  getMemorialSettings,
  listOccupiedCells
} from "@/lib/memorial-db";
import {
  computeMemorialTotal,
  daysInclusive,
  MEMORIAL_EPITHET_MAX,
  MEMORIAL_TEMPLATES,
  type MemorialDeathDate
} from "@/lib/memorial-types";
import { isIsoDate } from "@/lib/hebrew-civil-date";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

type Body = {
  displayFrom?: string;
  displayUntil?: string;
  honoreeNames?: string;
  epithet?: string;
  deathDates?: MemorialDeathDate[];
  cellIndexes?: number[];
  inscriptionPrefix?: string;
  templateKey?: string;
  requesterName?: string;
  requesterPhone?: string;
  requesterEmail?: string;
  notes?: string;
  website?: string; // honeypot
};

export async function POST(
  request: Request,
  context: { params: Promise<{ synagogueId: string }> }
) {
  const { synagogueId: rawId } = await context.params;
  const synagogueId = parseSynagogueId(rawId ?? "");
  if (!synagogueId) {
    return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  }

  const body = (await request.json()) as Body;
  if (String(body.website ?? "").trim()) {
    return NextResponse.json({ ok: true, data: { id: "ok" } });
  }

  await expireStaleMemorials(synagogueId);
  const settings = await getMemorialSettings(synagogueId);
  if (settings.error) {
    return NextResponse.json({ ok: false, error: settings.error }, { status: 500 });
  }
  if (!settings.row?.enabled) {
    return NextResponse.json({ ok: false, error: "orders_disabled" }, { status: 403 });
  }

  const displayFrom = String(body.displayFrom ?? "").trim();
  const displayUntil = String(body.displayUntil ?? "").trim();
  if (!isIsoDate(displayFrom) || !isIsoDate(displayUntil) || displayUntil < displayFrom) {
    return NextResponse.json({ ok: false, error: "invalid_dates" }, { status: 400 });
  }

  const honoreeNames = String(body.honoreeNames ?? "").trim().slice(0, 500);
  if (!honoreeNames) {
    return NextResponse.json({ ok: false, error: "missing_names" }, { status: 400 });
  }

  const epithet = String(body.epithet ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MEMORIAL_EPITHET_MAX);

  const cellIndexes = normalizeCellIndexes(Array.isArray(body.cellIndexes) ? body.cellIndexes.map(Number) : []);
  if (!cellIndexes.length) {
    return NextResponse.json({ ok: false, error: "invalid_cells" }, { status: 400 });
  }

  const occupied = await listOccupiedCells(synagogueId, displayFrom, displayUntil);
  if (occupied.error) {
    return NextResponse.json({ ok: false, error: occupied.error }, { status: 500 });
  }
  const occ = new Set(occupied.cells);
  if (cellIndexes.some((i) => occ.has(i))) {
    return NextResponse.json({ ok: false, error: "cells_occupied" }, { status: 409 });
  }
  if (!isValidMemorialPlacement(cellIndexes, occ)) {
    return NextResponse.json(
      { ok: false, error: occ.size ? "not_adjacent" : "invalid_cells" },
      { status: 400 }
    );
  }

  const template = MEMORIAL_TEMPLATES.find((t) => t.key === body.templateKey);
  const inscriptionPrefix =
    String(body.inscriptionPrefix ?? "").trim().slice(0, 80) || template?.prefix || "לע״נ";

  const deathDates = Array.isArray(body.deathDates)
    ? body.deathDates
        .map((d) => ({
          gregorianDate: d.gregorianDate,
          hebrewDay: d.hebrewDay,
          hebrewMonth: d.hebrewMonth,
          hebrewYear: d.hebrewYear,
          label: String(d.label ?? "").trim().slice(0, 120)
        }))
        .filter((d) => d.label)
        .slice(0, 8)
    : [];

  const daysCount = daysInclusive(displayFrom, displayUntil);
  const unitPrice = settings.row.pricePerCellPerDay;
  const totalPrice = computeMemorialTotal(unitPrice, cellIndexes.length, daysCount);

  const created = await createMemorial({
    synagogueId,
    displayFrom,
    displayUntil,
    honoreeNames,
    epithet,
    deathDates,
    cellIndexes,
    cellCount: cellIndexes.length,
    daysCount,
    unitPrice,
    totalPrice,
    inscriptionPrefix,
    templateKey: template?.key ?? null,
    requesterName: String(body.requesterName ?? "").trim().slice(0, 120),
    requesterPhone: String(body.requesterPhone ?? "").trim().slice(0, 40),
    requesterEmail: String(body.requesterEmail ?? "").trim().slice(0, 160),
    notes: String(body.notes ?? "").trim().slice(0, 1000)
  });

  if (created.error || !created.row) {
    return NextResponse.json({ ok: false, error: created.error ?? "save_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, data: { id: created.row.id } });
}
