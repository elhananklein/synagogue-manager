import Link from "next/link";
import { notFound } from "next/navigation";
import { MemorialStatusView } from "@/components/memorial/memorial-status-view";
import { memorialPublicPath } from "@/lib/memorial-types";
import { parseSynagogueId } from "@/lib/synagogue-id";

export const dynamic = "force-dynamic";

export default async function MemorialStatusPage({
  params
}: {
  params: Promise<{ synagogueId: string; id: string }>;
}) {
  const { synagogueId: raw, id } = await params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId || !id) notFound();

  return (
    <main className="container py-8">
      <p className="text-sm text-muted-foreground">
        <Link href={memorialPublicPath(synagogueId)} className="underline">
          ← הזמנה חדשה
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-bold">סטטוס הנצחה</h1>
      <div className="mt-6 max-w-2xl">
        <MemorialStatusView synagogueId={synagogueId} memorialId={id} />
      </div>
    </main>
  );
}
