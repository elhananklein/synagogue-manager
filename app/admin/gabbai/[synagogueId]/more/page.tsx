import Link from "next/link";
import { Bell, BookOpen, Flame, Mic2, Monitor, ScrollText, Settings, Tv, Users } from "lucide-react";
import { gabbaiWallPreviewHref } from "@/lib/handheld";
import { isPushNotificationsEnabled } from "@/lib/push-feature";

export default async function GabbaiMorePage({
  params
}: {
  params: Promise<{ synagogueId: string }>;
}) {
  const { synagogueId } = await params;
  const base = `/admin/gabbai/${encodeURIComponent(synagogueId)}`;
  const pushEnabled = isPushNotificationsEnabled(synagogueId);

  return (
    <>
      <h1 className="gabbai-lead">עוד פעולות</h1>
      <p className="gabbai-hint">הגדרות שמשנים לעיתים רחוקות יותר.</p>
      <div className="gabbai-task-grid">
        {pushEnabled ? (
          <Link href={`${base}/push`} className="gabbai-task-card">
            <span className="gabbai-task-icon">
              <Bell className="h-5 w-5" aria-hidden />
            </span>
            <span>
              <h2>התראות לקהל</h2>
              <p>שליחת הודעת Push למי שהתקין את האפליקציה</p>
            </span>
          </Link>
        ) : null}
        <Link href={`${base}/settings`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <Settings className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>הגדרות בית הכנסת</h2>
            <p>שם, מניינים, נוסח והלכה יומית</p>
          </span>
        </Link>
        <Link href={`${base}/look`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <Monitor className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>מראה המסך</h2>
            <p>סגנון, צבעים, פונט ומסכים מתחלפים</p>
          </span>
        </Link>
        <Link href={`${base}/memorials`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <Flame className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>הנצחות</h2>
            <p>לוח הנצחות על הקיר — אישור, מחיר וקישור הזמנה</p>
          </span>
        </Link>
        <a href={gabbaiWallPreviewHref(synagogueId)} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <Tv className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>צפייה במסך</h2>
            <p>תצוגת הקיר כמו בטלוויזיה — גם מהטלפון</p>
          </span>
        </a>
        <Link href={`${base}/congregants`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <Users className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>מתפללים</h2>
            <p>כרטיס מתפלל, מניין, וייבוא מאקסל</p>
          </span>
        </Link>
        <Link href={`${base}/aliyot`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <ScrollText className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>עליות</h2>
            <p>מי עלה לתורה בשבת ובחג</p>
          </span>
        </Link>
        <Link href={`${base}/duties`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <Mic2 className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>תורנויות שבת</h2>
            <p>חזנים, בעל קורא, אנעים — שיבוץ ומסך קיר</p>
          </span>
        </Link>
        <Link href={`${base}/guide`} className="gabbai-task-card">
          <span className="gabbai-task-icon">
            <BookOpen className="h-5 w-5" aria-hidden />
          </span>
          <span>
            <h2>הסבר למערכת</h2>
            <p>מדריך פשוט, עם צילומי קיר וטלפון</p>
          </span>
        </Link>
      </div>
    </>
  );
}
