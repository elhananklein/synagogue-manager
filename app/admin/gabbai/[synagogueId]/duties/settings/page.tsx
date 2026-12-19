import { ServiceDutiesSettingsPanel } from "@/components/admin/service-duties-settings-panel";

export default async function DutiesSettingsPage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  return (
    <>
      <h1 className="gabbai-page-title">תורנויות — הגדרות</h1>
      <ServiceDutiesSettingsPanel synagogueId={synagogueId} />
    </>
  );
}
