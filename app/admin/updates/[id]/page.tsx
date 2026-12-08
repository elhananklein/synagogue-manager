import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LogoutButton } from "@/components/admin/logout-button";
import { getAdminContext } from "@/lib/auth";
import { getSystemAnnouncement } from "@/lib/system-announcements-db";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("he-IL");
  } catch {
    return iso;
  }
}

export default async function AdminUpdateDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await getAdminContext();
  if (!ctx) redirect("/admin/login");

  const { id } = await params;
  const found = await getSystemAnnouncement(id);
  if (!found.row) notFound();

  const item = found.row;
  // גבאי רואה רק הודעות שפורסמו; מנהל מערכת יכול גם טיוטות
  if (item.status !== "published" && ctx.role !== "system") {
    notFound();
  }

  return (
    <main className="container py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            <Link href="/admin/updates" className="underline">
              ← כל העדכונים
            </Link>
          </p>
          <h1 className="mt-2 text-2xl font-bold">{item.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {item.status === "published" ? `פורסם ${formatDate(item.publishedAt)}` : "טיוטה (רק למנהל מערכת)"}
          </p>
        </div>
        <LogoutButton />
      </div>

      <article className="mt-8 max-w-2xl space-y-6">
        {item.summary ? (
          <p className="rounded-md border border-border bg-muted/40 p-3 text-base">{item.summary}</p>
        ) : null}

        {item.body.trim() ? (
          <section>
            <h2 className="text-lg font-semibold">מה חדש</h2>
            <div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{item.body}</div>
          </section>
        ) : null}

        {item.actionItems.trim() ? (
          <section className="rounded-md border border-amber-300 bg-amber-50 p-4">
            <h2 className="text-lg font-semibold text-amber-950">מה לעשות אצלכם</h2>
            <div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-amber-950">
              {item.actionItems}
            </div>
          </section>
        ) : null}
      </article>
    </main>
  );
}
