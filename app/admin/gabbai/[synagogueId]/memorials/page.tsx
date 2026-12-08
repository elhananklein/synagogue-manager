import { MemorialsPanel } from "@/components/admin/memorials-panel";

export default async function GabbaiMemorialsPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;

  return (
    <>
      <h1 className="gabbai-lead">הנצחות</h1>
      <p className="gabbai-hint">
        אישור הזמנות ללוח ההנצחות על מסך הקיר, מחיר למשבצת, וקישור לדף ההזמנה הציבורי.
      </p>
      <MemorialsPanel synagogueId={synagogueId} />
    </>
  );
}
