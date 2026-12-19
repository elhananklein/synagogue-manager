import { ServiceDutiesAssignPanel } from "@/components/admin/service-duties-assign-panel";

export default async function DutiesAssignPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  return (
    <>
      <h1 className="gabbai-page-title">תורנויות שבת</h1>
      <ServiceDutiesAssignPanel synagogueId={synagogueId} />
    </>
  );
}
