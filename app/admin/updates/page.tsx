import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminPushOptIn } from "@/components/admin/admin-push-opt-in";
import { LogoutButton } from "@/components/admin/logout-button";
import { getAdminContext } from "@/lib/auth";
import { listSystemAnnouncements } from "@/lib/system-announcements-db";

export const dynamic = "force-dynamic";

function formatDate(iso: string | null) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("he-IL");
  } catch {
    return iso;
  }
}

export default async function AdminUpdatesListPage() {
  const ctx = await getAdminContext();
  if (!ctx) redirect("/admin/login");

  const list = await listSystemAnnouncements({ publishedOnly: true, limit: 40 });
  const rows = list.rows;

  return (
    <main className="container py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            <Link href="/admin" className="underline">
              ← אזור ניהול
            </Link>
          </p>
          <h1 className="mt-2 text-2xl font-bold">מה חדש במערכת</h1>
          <p className="mt-2 text-muted-foreground">עדכונים ושיפורים במערכת.</p>
        </div>
        <LogoutButton />
      </div>

      <div className="mt-6 max-w-2xl">
        <AdminPushOptIn />
        <ul className="grid gap-2">
          {rows.map((item) => (
            <li key={item.id}>
              <Link
                href={`/admin/updates/${item.id}`}
                className="block rounded-md border border-border p-3 hover:bg-muted"
              >
                <span className="font-semibold">{item.title}</span>
                {item.publishedAt ? (
                  <span className="mr-2 text-sm text-muted-foreground">{formatDate(item.publishedAt)}</span>
                ) : null}
                {item.summary ? <p className="mt-1 text-sm text-muted-foreground">{item.summary}</p> : null}
              </Link>
            </li>
          ))}
          {!rows.length ? (
            <li className="text-sm text-muted-foreground">עדיין אין עדכונים שפורסמו.</li>
          ) : null}
        </ul>
        {list.error === "missing_admin_push_tables" ? (
          <p className="mt-4 text-sm text-amber-700">חסרות טבלאות במסד — הריצו את מיגרציית העדכונים.</p>
        ) : null}
      </div>
    </main>
  );
}
