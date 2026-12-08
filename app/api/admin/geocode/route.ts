import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

type NominatimResult = {
  display_name?: string;
  lat?: string;
  lon?: string;
};

/**
 * פרוקסי ל־Nominatim — קריאה ישירה מהדפדפן נחסמת (CORS / User-Agent).
 * לפי מדיניות השימוש: חובה User-Agent מזהה.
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

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("countrycodes", "il");
  url.searchParams.set("accept-language", "he");
  url.searchParams.set("limit", "6");
  url.searchParams.set("q", q);

  try {
    const res = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "synagogue-admin/1.0 (https://github.com; location-picker)"
      },
      next: { revalidate: 0 }
    });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: "upstream_failed", status: res.status }, { status: 502 });
    }
    const raw = (await res.json()) as NominatimResult[];
    const results = (Array.isArray(raw) ? raw : [])
      .filter((item) => typeof item.display_name === "string" && item.lat && item.lon)
      .map((item) => ({
        display_name: String(item.display_name),
        lat: String(item.lat),
        lon: String(item.lon)
      }));
    return NextResponse.json({ ok: true, results });
  } catch {
    return NextResponse.json({ ok: false, error: "network" }, { status: 502 });
  }
}
