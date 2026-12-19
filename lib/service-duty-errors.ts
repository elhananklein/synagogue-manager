/** הודעות שגיאה בעברית ל־API של תורנויות (בטוח לשימוש בצד לקוח). */
export function mapServiceDutyApiError(code: string | null | undefined): string {
  switch (code) {
    case "missing_service_duty_tables":
      return "כדי להשתמש בתורנויות צריך להריץ ב-Supabase את הקובץ supabase/service-duties-migration.sql.";
    case "missing_service_role_key":
      return "השרת לא מוגדר לגישה למסד הנתונים.";
    case "invalid_minyan":
      return "המניין לא נמצא.";
    case "invalid_date":
      return "תאריך לא תקין.";
    case "invalid_role":
      return "תפקיד לא תקין.";
    case "invalid_congregant":
      return "מתפלל לא תקין.";
    case "invalid_range":
      return "טווח לא תקין.";
    case "invalid_body":
      return "הבקשה לא תקינה.";
    case "no_candidates":
      return "אין מתפללים שסומנו כמעוניינים בתפקיד הזה. סמנו מתפללים בכרטיס או ברשימת המתפללים.";
    case "no_person":
      return "בחרו מתפלל או הקלידו שם אורח.";
    case "too_many_dates":
      return "הטווח גדול מדי.";
    case "unauthorized":
      return "צריך להתחבר מחדש.";
    case "forbidden":
      return "אין הרשאה.";
    default:
      return code ? "הפעולה נכשלה. נסו שוב." : "הפעולה נכשלה.";
  }
}

export const SERVICE_DUTY_CLIENT_ERRORS = new Set([
  "invalid_minyan",
  "invalid_date",
  "invalid_role",
  "invalid_congregant",
  "invalid_range",
  "invalid_body",
  "no_candidates",
  "no_person",
  "too_many_dates"
]);
