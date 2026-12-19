"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, BookOpen, CalendarDays, Home, Megaphone, Settings, Sun } from "lucide-react";
import { AdminPushOptIn } from "@/components/admin/admin-push-opt-in";
import { GabbaiBusyOverlay } from "@/components/admin/gabbai-busy-overlay";
import { LogoutButton } from "@/components/admin/logout-button";
import { GabbaiWorkspaceProvider } from "@/components/admin/gabbai-workspace-provider";

const NAV = [
  { href: "", label: "ראשי", Icon: Home },
  { href: "/prayers", label: "תפילות", Icon: CalendarDays },
  { href: "/bulletin", label: "מודעות", Icon: Megaphone },
  { href: "/shabbat", label: "שבת וחג", Icon: Sun },
  { href: "/more", label: "עוד", Icon: Settings }
] as const;

function navHref(synagogueId: string, suffix: string) {
  return `/admin/gabbai/${encodeURIComponent(synagogueId)}${suffix}`;
}

export function GabbaiShell({
  synagogueId,
  synagogueName,
  adminHubHref = null,
  adminHubLabel = "ממשק מנהל המערכת",
  children
}: {
  synagogueId: string;
  synagogueName: string;
  adminHubHref?: string | null;
  adminHubLabel?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const base = `/admin/gabbai/${synagogueId}`;
  const homeHref = navHref(synagogueId, "");
  const isHome = pathname === base;

  return (
    <GabbaiWorkspaceProvider synagogueId={synagogueId}>
      <div className="gabbai-shell">
        <GabbaiBusyOverlay />
        <header className="gabbai-top">
          {isHome ? null : (
            <Link href={homeHref} className="gabbai-back-top" aria-label="חזרה למסך הראשי">
              <ArrowRight className="h-5 w-5" aria-hidden />
              <span>חזרה</span>
            </Link>
          )}
          <h1>{synagogueName || "בית הכנסת"}</h1>
          <div className="gabbai-top-actions">
            <Link
              href={navHref(synagogueId, "/guide")}
              className="gabbai-system-link"
              aria-label="הסבר למערכת"
              aria-current={pathname.startsWith(`${base}/guide`) ? "page" : undefined}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden />
              הסבר
            </Link>
            {adminHubHref ? (
              <Link href={adminHubHref} className="gabbai-system-link" aria-label={adminHubLabel}>
                {adminHubHref === "/admin" ? "מערכת" : "בתי כנסת"}
              </Link>
            ) : null}
            <LogoutButton className="gabbai-logout" />
          </div>
        </header>
        <nav className="gabbai-nav gabbai-nav--top" aria-label="ניהול">
          {NAV.map(({ href, label, Icon }) => {
            const to = navHref(synagogueId, href);
            const current =
              href === ""
                ? pathname === base
                : href === "/more"
                  ? pathname.startsWith(`${base}/more`) ||
                    pathname.startsWith(`${base}/look`) ||
                    pathname.startsWith(`${base}/settings`) ||
                    pathname.startsWith(`${base}/congregants`) ||
                    pathname.startsWith(`${base}/aliyot`) ||
                    pathname.startsWith(`${base}/duties`) ||
                    pathname.startsWith(`${base}/push`) ||
                    pathname.startsWith(`${base}/guide`)
                  : pathname.startsWith(base + href);
            return (
              <Link key={href || "home"} href={to} aria-current={current ? "page" : undefined}>
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="gabbai-body">
          {isHome ? null : (
            <Link href={homeHref} className="gabbai-back">
              <ArrowRight className="h-5 w-5" aria-hidden />
              חזרה למסך הראשי
            </Link>
          )}
          {isHome ? <AdminPushOptIn /> : null}
          {children}
          {isHome ? (
            <p className="gabbai-admin-hub">
              <Link href="/admin/updates">מה חדש במערכת</Link>
              {adminHubHref ? (
                <>
                  {" · "}
                  <Link href={adminHubHref}>{adminHubLabel}</Link>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
        <nav className="gabbai-nav gabbai-nav--bottom" aria-label="ניהול">
          {NAV.map(({ href, label, Icon }) => {
            const to = navHref(synagogueId, href);
            const current =
              href === ""
                ? pathname === base
                : href === "/more"
                  ? pathname.startsWith(`${base}/more`) ||
                    pathname.startsWith(`${base}/look`) ||
                    pathname.startsWith(`${base}/settings`) ||
                    pathname.startsWith(`${base}/congregants`) ||
                    pathname.startsWith(`${base}/aliyot`) ||
                    pathname.startsWith(`${base}/duties`) ||
                    pathname.startsWith(`${base}/push`) ||
                    pathname.startsWith(`${base}/guide`)
                  : pathname.startsWith(base + href);
            return (
              <Link key={`m-${href || "home"}`} href={to} aria-current={current ? "page" : undefined}>
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </GabbaiWorkspaceProvider>
  );
}
