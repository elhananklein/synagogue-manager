import { ServiceDutiesMessagesPanel } from "@/components/admin/service-duties-messages-panel";

export default async function DutiesMessagesPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  return (
    <>
      <h1 className="gabbai-page-title">תורנויות — הודעות</h1>
      <ServiceDutiesMessagesPanel synagogueId={synagogueId} />
    </>
  );
}
