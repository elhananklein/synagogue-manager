import { notFound } from "next/navigation";
import { MemorialOrderForm } from "@/components/memorial/memorial-order-form";
import { parseSynagogueId } from "@/lib/synagogue-id";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export default async function MemorialOrderPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId: raw } = await params;
  const synagogueId = parseSynagogueId(raw ?? "");
  if (!synagogueId) notFound();

  const admin = getSupabaseAdminClient();
  let name = synagogueId;
  if (admin) {
    const res = await admin.from("synagogues").select("name").eq("id", synagogueId).maybeSingle();
    if (res.data?.name) name = String(res.data.name);
  }

  return (
    <main className="container py-8">
      <h1 className="text-2xl font-bold">הזמנת הנצחה</h1>
      <div className="mt-6 max-w-3xl">
        <MemorialOrderForm synagogueId={synagogueId} synagogueName={name} />
      </div>
    </main>
  );
}
