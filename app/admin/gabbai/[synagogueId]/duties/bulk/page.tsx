import { ServiceDutiesBulkPanel } from "@/components/admin/service-duties-bulk-panel";

export default async function DutiesBulkPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  return (
    <>
      <h1 className="gabbai-page-title">תורנויות — מילוי תקופתי</h1>
      <ServiceDutiesBulkPanel synagogueId={synagogueId} />
    </>
  );
}
