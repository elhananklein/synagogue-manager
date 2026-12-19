import { requireGabbaiSynagogue } from "@/lib/congregant-access";
import { renderShabbatGabbaiReportHtml } from "@/lib/shabbat-gabbai-report-html";
import { buildShabbatGabbaiReport } from "@/lib/shabbat-gabbai-report";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ synagogueId: string }> }) {
  const { synagogueId: raw } = await context.params;
  const synagogueId = parseSynagogueId(raw ?? "");
  const access = await requireGabbaiSynagogue(raw ?? "");
  if ("error" in access) {
    return new Response("<p dir=rtl>אין הרשאה</p>", {
      status: 401,
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }
  if (!synagogueId) {
    return new Response("<p dir=rtl>בית כנסת לא תקין</p>", {
      status: 400,
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }

  const url = new URL(request.url);
  const minyanId = url.searchParams.get("minyanId")?.trim() ?? "";
  const weeks = Math.min(8, Math.max(1, Number(url.searchParams.get("weeks") ?? 2) || 2));
  const pastWeeks = Math.min(8, Math.max(0, Number(url.searchParams.get("past") ?? 4) || 4));
  if (!minyanId) {
    return new Response("<p dir=rtl>חסר מניין</p>", {
      status: 400,
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }

  const built = await buildShabbatGabbaiReport({
    synagogueId,
    minyanId,
    upcomingWeeks: weeks,
    pastWeeks
  });
  if (!built.report) {
    return new Response(`<p dir=rtl>לא ניתן להפיק דוח${built.error ? ` (${built.error})` : ""}</p>`, {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" }
    });
  }

  return new Response(renderShabbatGabbaiReportHtml(built.report), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
  });
}
