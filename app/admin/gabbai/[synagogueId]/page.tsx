import Link from "next/link";
import { BookOpen, CalendarDays, GraduationCap, Megaphone, Mic2, Monitor, ScrollText, Sun, Users } from "lucide-react";

export default async function GabbaiHomePage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  const base = `/admin/gabbai/${encodeURIComponent(synagogueId)}`;

  const tasks = [
    {
      href: `${base}/prayers`,
      title: "זמני תפילה",
      desc: "לשנות סליחות, שחרית, מנחה או ערבית — לחול ולשבת",
      Icon: CalendarDays
    },
    {
      href: `${base}/bulletin`,
      title: "לוח מודעות",
      desc: "לפרסם הודעה או תמונה על המסך בבית הכנסת",
      Icon: Megaphone
    },
    {
      href: `${base}/shabbat`,
      title: "שבתות וחגים",
      desc: "לוח זמנים לשבת הקרובה או לחג",
      Icon: Sun
    },
    {
      href: `${base}/lessons`,
      title: "שיעורים",
      desc: "לוח שיעורים ומסגרות (ערבי לימוד)",
      Icon: GraduationCap
    },
    {
      href: `${base}/look`,
      title: "מראה המסך",
      desc: "צבעים, פונט, ואילו מסכים יוצגו על הקיר",
      Icon: Monitor
    },
    {
      href: `${base}/congregants`,
      title: "מתפללים",
      desc: "לרשום מתפלל, לערוך כרטיס, או לייבא מאקסל",
      Icon: Users
    },
    {
      href: `${base}/aliyot`,
      title: "עליות",
      desc: "לסמן מי עלה לתורה בשבת ובחג",
      Icon: ScrollText
    },
    {
      href: `${base}/duties`,
      title: "תורנויות שבת",
      desc: "חזנים, בעל קורא ואנעים זמירות — שיבוץ והודעות",
      Icon: Mic2
    },
    {
      href: `${base}/guide`,
      title: "הסבר למערכת",
      desc: "מה כל שינוי עושה, לפי מסכי הניהול",
      Icon: BookOpen
    }
  ];

  return (
    <>
      <h1 className="gabbai-lead">מה תרצו לעדכן?</h1>
      <p className="gabbai-hint">בחרו פעולה. השמירה היא רק למסך שבו אתם נמצאים.</p>
      <div className="gabbai-task-grid">
        {tasks.map(({ href, title, desc, Icon }) => (
          <Link key={href} href={href} className="gabbai-task-card">
            <span className="gabbai-task-icon">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <h2>{title}</h2>
              <p>{desc}</p>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
