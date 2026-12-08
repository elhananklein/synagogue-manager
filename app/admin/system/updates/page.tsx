import Link from "next/link";
import { LogoutButton } from "@/components/admin/logout-button";
import { SystemAnnouncementsPanel } from "@/components/admin/system-announcements-panel";
import { AdminPushOptIn } from "@/components/admin/admin-push-opt-in";

export const dynamic = "force-dynamic";

export default function SystemUpdatesPage() {
  return (
    <main className="container py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            <Link href="/admin/system" className="underline">
              ← בתי כנסת וגבאים
            </Link>
          </p>
          <h1 className="mt-2 text-2xl font-bold">עדכוני מערכת לגבאים</h1>
          <p className="mt-2 text-muted-foreground">
            הטיוטה מגיעה מוכנה מהריפו. עברו על התוכן, עדכנו הוראות אם צריך, ואשרו שליחה לכל הגבאים.
          </p>
        </div>
        <LogoutButton />
      </div>

      <div className="mt-6 max-w-3xl">
        <AdminPushOptIn />
        <SystemAnnouncementsPanel />
      </div>
    </main>
  );
}
