import { ServiceDutiesActualPanel } from "@/components/admin/service-duties-actual-panel";

export default async function DutiesActualPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  return (
    <>
      <h1 className="gabbai-page-title">תורנויות — רישום בפועל</h1>
      <ServiceDutiesActualPanel synagogueId={synagogueId} />
    </>
  );
}
