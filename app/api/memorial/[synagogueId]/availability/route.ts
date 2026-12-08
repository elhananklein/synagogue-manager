import { NextResponse } from "next/server";
import {
  expireStaleMemorials,
  getMemorialSettings,
  listOccupiedCells
} from "@/lib/memorial-db";
import { MEMORIAL_CELL_COUNT, daysInclusive } from "@/lib/memorial-types";
import { parseSynagogueId } from "@/lib/synagogue-id";
import { isIsoDate } from "@/lib/hebrew-civil-date";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ synagogueId: string }> }
) {
  const { synagogueId: rawId } = await context.params;
  const synagogueId = parseSynagogueId(rawId ?? "");
  if (!synagogueId) {
    return NextResponse.json({ ok: false, error: "invalid_synagogue" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const from = (searchParams.get("from") ?? "").trim();
  const until = (searchParams.get("until") ?? "").trim();
  if (!isIsoDate(from) || !isIsoDate(until) || until < from) {
    return NextResponse.json({ ok: false, error: "invalid_dates" }, { status: 400 });
  }

  await expireStaleMemorials(synagogueId);
  const settings = await getMemorialSettings(synagogueId);
  if (settings.error === "missing_memorial_tables") {
    return NextResponse.json({ ok: false, error: "missing_memorial_tables" }, { status: 500 });
  }
  if (settings.error) {
    return NextResponse.json({ ok: false, error: settings.error }, { status: 500 });
  }

  const occupied = await listOccupiedCells(synagogueId, from, until);
  if (occupied.error) {
    return NextResponse.json({ ok: false, error: occupied.error }, { status: 500 });
  }

  const freeCount = MEMORIAL_CELL_COUNT - occupied.cells.length;
  const days = daysInclusive(from, until);

  return NextResponse.json({
    ok: true,
    data: {
      enabled: settings.row?.enabled ?? true,
      pricePerCellPerDay: settings.row?.pricePerCellPerDay ?? 0,
      occupiedCells: occupied.cells,
      freeCellCount: freeCount,
      totalCells: MEMORIAL_CELL_COUNT,
      daysCount: days
    }
  });
}
