"use client";

import { useCallback, useEffect, useState } from "react";
import { ServiceDutySubnav } from "@/components/admin/service-duty-subnav";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_SERVICE_DUTY_MESSAGE_TEMPLATE,
  SERVICE_DUTY_MESSAGE_PLACEHOLDERS
} from "@/lib/service-duty-message";
import {
  DEFAULT_SERVICE_DUTY_WALL_SETTINGS,
  type ServiceDutyWallSettings
} from "@/lib/service-duty-roles";
import { useGabbaiWorkspace } from "@/lib/gabbai-workspace";

export function ServiceDutiesSettingsPanel({ synagogueId }: { synagogueId: string }) {
  const { minyanim, isLoading, error: loadError } = useGabbaiWorkspace(synagogueId);
  const [minyanId, setMinyanId] = useState("");
  const [settings, setSettings] = useState<ServiceDutyWallSettings>({ ...DEFAULT_SERVICE_DUTY_WALL_SETTINGS });
  const [template, setTemplate] = useState(DEFAULT_SERVICE_DUTY_MESSAGE_TEMPLATE);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!minyanId && minyanim[0]?.id) setMinyanId(minyanim[0].id);
  }, [minyanim, minyanId]);

  const load = useCallback(async () => {
    if (!minyanId) return;
    setError(null);
    const res = await fetch(
      `/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/settings?minyanId=${encodeURIComponent(minyanId)}`,
      { cache: "no-store" }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      data?: { settings: ServiceDutyWallSettings; template: string };
    };
    if (!data.ok || !data.data) {
      setError(data.error || "שגיאה בטעינה");
      return;
    }
    setSettings(data.data.settings);
    setTemplate(data.data.template);
  }, [synagogueId, minyanId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/gabbai/${encodeURIComponent(synagogueId)}/duties/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minyanId, settings, template })
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!data.ok) {
        setError(data.error || "שמירה נכשלה");
        return;
      }
      setMessage("ההגדרות נשמרו");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <p className="gabbai-hint">טוען…</p>;
  if (loadError) return <p className="gabbai-err">{loadError}</p>;

  const toggles: Array<{ key: keyof ServiceDutyWallSettings; label: string }> = [
    { key: "showChazanKabbalat", label: "הצג חזן קבלת שבת על הקיר" },
    { key: "showChazanShacharit", label: "הצג חזן שחרית על הקיר" },
    { key: "showChazanMusaf", label: "הצג חזן מוסף על הקיר" },
    { key: "showBaalKoreh", label: "הצג בעל קורא על הקיר" },
    { key: "showAnimZemirot", label: "הצג אנעים זמירות על הקיר" }
  ];

  return (
    <>
      <ServiceDutySubnav synagogueId={synagogueId} active="settings" />
      <p className="gabbai-hint">
        מסך «תורנויות שבת» מופעל ב«מראה המסך». כאן קובעים אילו תפקידים יופיעו בתוכו, ואת נוסח הוואטסאפ.
      </p>
      <label className="mb-3 grid max-w-sm gap-1 text-sm">
        <span>מניין</span>
        <select
          className="h-10 rounded-md border border-border bg-background px-2"
          value={minyanId}
          onChange={(e) => setMinyanId(e.target.value)}
        >
          {minyanim.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <div className="mb-4 grid gap-2">
        {toggles.map((t) => (
          <label key={t.key} className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(settings[t.key])}
              onChange={(e) => setSettings((s) => ({ ...s, [t.key]: e.target.checked }))}
            />
            {t.label}
          </label>
        ))}
      </div>
      <label className="mb-4 grid max-w-sm gap-1 text-sm">
        <span>סגנון שם על הקיר</span>
        <select
          className="h-10 rounded-md border border-border bg-background px-2"
          value={settings.wallNameStyle}
          onChange={(e) =>
            setSettings((s) => ({
              ...s,
              wallNameStyle: e.target.value as ServiceDutyWallSettings["wallNameStyle"]
            }))
          }
        >
          <option value="prayer">שם לתפילה</option>
          <option value="full">שם מלא</option>
          <option value="first">שם פרטי</option>
        </select>
      </label>
      <label className="grid max-w-2xl gap-1 text-sm">
        <span>תבנית הודעת וואטסאפ</span>
        <textarea
          className="min-h-32 rounded-md border border-border bg-background p-3"
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
        />
      </label>
      <p className="mt-1 text-xs text-muted-foreground">
        מציינים: {SERVICE_DUTY_MESSAGE_PLACEHOLDERS.map((p) => p.token).join(" · ")}
      </p>
      <div className="mt-4">
        <Button type="button" disabled={busy} onClick={() => void save()}>
          שמירת הגדרות
        </Button>
      </div>
      {message ? <p className="mt-2 text-sm text-green-700">{message}</p> : null}
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </>
  );
}
