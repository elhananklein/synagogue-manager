import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

type GeocodeResult = {
  display_name: string;
  lat: string;
  lon: string;
};

type GovMapHit = {
  text?: string;
  originalText?: string;
  type?: string;
  shape?: string;
};

type NominatimResult = {
  display_name?: string;
  lat?: string;
  lon?: string;
};

const GOVMAP_ORIGIN = "https://www.govmap.gov.il";
const UA = "synagogue-admin/1.0 (location-picker)";

/** המרת Web Mercator (EPSG:3857) ל־WGS84 */
function mercatorToWgs84(x: number, y: number): { lat: number; lon: number } {
  const lon = (x / 20037508.34) * 180;
  let lat = (y / 20037508.34) * 180;
  lat = (180 / Math.PI) * (2 * Math.atan(Math.exp((lat * Math.PI) / 180)) - Math.PI / 2);
  return { lat, lon };
}

function parseGovMapShape(shape: string | undefined): { lat: number; lon: number } | null {
  if (!shape) return null;
  const m = shape.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
  if (!m) return null;
  const x = Number(m[1]);
  const y = Number(m[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return mercatorToWgs84(x, y);
}

function hitToResult(hit: GovMapHit): GeocodeResult | null {
  const coords = parseGovMapShape(hit.shape);
  const label = (hit.originalText || hit.text || "").trim();
  if (!coords || !label) return null;
  return {
    display_name: label,
    lat: coords.lat.toFixed(6),
    lon: coords.lon.toFixed(6)
  };
}

/** סדר עדיפות: כתובת מדויקת → יישוב → רחוב → אחר */
function typeRank(type: string | undefined): number {
  switch ((type || "").toLowerCase()) {
    case "address":
      return 0;
    case "settlement":
      return 1;
    case "street":
      return 2;
    case "poi":
      return 3;
    default:
      return 4;
  }
}

async function searchGovMap(q: string): Promise<GeocodeResult[]> {
  const res = await fetch(`${GOVMAP_ORIGIN}/api/search-service/autocomplete`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: GOVMAP_ORIGIN,
      Referer: `${GOVMAP_ORIGIN}/`
    },
    body: JSON.stringify({ searchText: q }),
    next: { revalidate: 0 }
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { results?: GovMapHit[]; suggestions?: GovMapHit[] };
  const hits = [...(data.results ?? []), ...(data.suggestions ?? [])].sort(
    (a, b) => typeRank(a.type) - typeRank(b.type)
  );

  const seen = new Set<string>();
  const out: GeocodeResult[] = [];
  for (const hit of hits) {
    const item = hitToResult(hit);
    if (!item) continue;
    const key = `${item.display_name}|${item.lat}|${item.lon}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 8) break;
  }
  return out;
}

async function searchNominatim(q: string): Promise<GeocodeResult[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "il");
  url.searchParams.set("accept-language", "he");
  url.searchParams.set("limit", "6");
  url.searchParams.set("q", q);

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json", "User-Agent": UA },
    next: { revalidate: 0 }
  });
  if (!res.ok) return [];
  const raw = (await res.json()) as NominatimResult[];
  return (Array.isArray(raw) ? raw : [])
    .filter((item) => typeof item.display_name === "string" && item.lat && item.lon)
    .map((item) => ({
      display_name: String(item.display_name),
      lat: String(item.lat),
      lon: String(item.lon)
    }));
}

/**
 * חיפוש כתובות/יישובים בישראל.
 * מקור ראשי: GovMap (כתובות בעברית). גיבוי: Nominatim.
 */
export async function GET(request: Request) {
  const ctx = await getAdminContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json({ ok: false, error: "missing_query" }, { status: 400 });
  }

  try {
    let results = await searchGovMap(q);
    if (!results.length) {
      results = await searchNominatim(q);
    }
    return NextResponse.json({ ok: true, results });
  } catch {
    return NextResponse.json({ ok: false, error: "network" }, { status: 502 });
  }
}
