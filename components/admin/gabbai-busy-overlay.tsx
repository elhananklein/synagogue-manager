"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";

function samePage(href: string, pathname: string) {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return true;
    return url.pathname === pathname && url.search === window.location.search;
  } catch {
    return true;
  }
}

/** חיווי מיידי בלחיצה על קישור פנימי — עד שהניווט מסתיים. */
export function GabbaiBusyOverlay() {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(false);
  }, [pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:")
      ) {
        return;
      }
      if (samePage(href, pathname)) return;
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (!url.pathname.startsWith("/admin")) return;
      setBusy(true);
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pathname]);

  if (!busy) return null;

  return (
    <div className="gabbai-busy-overlay" role="status" aria-live="assertive" aria-busy="true">
      <div className="gabbai-busy-card">
        <Loader2 className="gabbai-busy-spinner h-8 w-8 animate-spin" aria-hidden />
        <p>רגע, טוען…</p>
      </div>
    </div>
  );
}
