import Link from "next/link";

const TABS = [
  { id: "assign", href: "", label: "שיבוץ" },
  { id: "actual", href: "/actual", label: "רישום בפועל" },
  { id: "bulk", href: "/bulk", label: "מילוי תקופתי" },
  { id: "messages", href: "/messages", label: "הודעות" },
  { id: "settings", href: "/settings", label: "הגדרות" },
  { id: "report", href: "/report", label: "דוח" }
] as const;

export function ServiceDutySubnav({
  synagogueId,
  active
}: {
  synagogueId: string;
  active: (typeof TABS)[number]["id"];
}) {
  const base = `/admin/gabbai/${encodeURIComponent(synagogueId)}/duties`;
  return (
    <nav className="aliyah-subnav" aria-label="תורנויות">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={`${base}${tab.href}`}
          className={active === tab.id ? "is-active" : undefined}
          aria-current={active === tab.id ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
