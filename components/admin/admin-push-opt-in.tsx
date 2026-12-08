"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  adminPushBannerDismissed,
  dismissAdminPushBanner,
  pushEnableBlockReason,
  pushErrorMessage,
  subscribeToAdminPush
} from "@/lib/push-client";

const ENABLED_KEY = "admin-push-enabled";

type Status = "loading" | "unsupported" | "insecure" | "ios_browser" | "denied" | "off" | "on";

function adminPushMarkedEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

function markAdminPushEnabled() {
  try {
    window.localStorage.setItem(ENABLED_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** באנר opt-in להתראות עדכוני מערכת עבור גבאים/מנהלים */
export function AdminPushOptIn() {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (adminPushMarkedEnabled() || adminPushBannerDismissed()) {
      setHidden(true);
      setStatus("on");
      return;
    }
    const block = pushEnableBlockReason();
    if (block) {
      setStatus(block);
      return;
    }
    if (typeof Notification !== "undefined" && Notification.permission === "denied") {
      setStatus("denied");
      return;
    }
    setStatus("off");
  }, []);

  if (hidden || status === "loading" || status === "on") return null;

  const blocked =
    status === "unsupported" || status === "insecure" || status === "ios_browser" || status === "denied";

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      await subscribeToAdminPush();
      markAdminPushEnabled();
      setStatus("on");
      setHidden(true);
    } catch (err) {
      const code = err instanceof Error ? err.message : "failed";
      if (code === "denied") setStatus("denied");
      else if (code === "unsupported") setStatus("unsupported");
      else if (code === "insecure") setStatus("insecure");
      else if (code === "ios_browser") setStatus("ios_browser");
      else setError(pushErrorMessage(code));
    } finally {
      setBusy(false);
    }
  }

  function hide() {
    dismissAdminPushBanner();
    setHidden(true);
  }

  return (
    <div
      className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm"
      role="region"
      aria-label="התראות עדכוני מערכת"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-amber-950">
            <Bell className="ml-1 inline h-4 w-4 align-text-bottom" aria-hidden />
            לקבל התראות על עדכוני מערכת?
          </p>
          <p className="mt-0.5 text-amber-900/80">כשמנהל המערכת מפרסם שיפורים — תקבלו דחיפה עם קישור לפרטים.</p>
          {blocked ? <p className="mt-1 text-amber-800">{pushErrorMessage(status)}</p> : null}
          {error ? <p className="mt-1 text-red-700">{error}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" size="sm" disabled={busy || blocked} onClick={() => void enable()}>
            {busy ? "…" : "אישור התראות"}
          </Button>
          <button type="button" className="rounded p-1 text-amber-800 hover:bg-amber-100" onClick={hide} aria-label="סגירה">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
