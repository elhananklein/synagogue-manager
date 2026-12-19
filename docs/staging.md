# סביבת Staging — בדיקות לפני פרוד

מטרה: כל שינוי (במיוחד מיגרציות SQL) נבדק מול **DB נפרד** לפני פרוד.

## ארכיטקטורה מומלצת

| שכבה | Staging | Production |
|---|---|---|
| Supabase | פרויקט חדש `synagogue-staging` | הפרויקט הקיים |
| Vercel | אותו פרויקט אפליקציה, env של **Preview** → Staging | env של **Production** → פרוד |
| זרימה | branch / PR → Preview URL | merge ל־main אחרי אישור |

**כלל ברזל:** Preview חייב להצביע ל־Supabase של Staging — לא ל־service role / URL של פרוד.

## אומדן מאמץ (הקמה ראשונה)

כ־**2–3.5 שעות** (בעיקר הרצת ~60 קבצי SQL).  
אחר כך: כל מיגרציה חדשה ≈ 10–20 דקות (Staging → בדיקה → פרוד).

---

## 1. יצירת פרויקט Supabase (Staging)

1. [supabase.com](https://supabase.com) → New project → שם למשל `synagogue-staging`.
2. Settings → API — העתיקו:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` `public` → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` → `SUPABASE_SERVICE_ROLE_KEY` (**סודי**)
3. SQL Editor — הריצו את כל הקבצים לפי [`supabase-migration-order.md`](supabase-migration-order.md).
4. Storage — ודאו ש־`synagogue-logos-storage.sql` רץ (דלי לוגואים).

### Authentication → URL Configuration

עדכנו אחרי שיש URL של Preview (או זמנית עם localhost):

- **Site URL:** כתובת ה־Preview הקבועה שלכם, או `http://localhost:3000` עד שתעדכנו
- **Redirect URLs** (בדיוק, בלי query):
  - `http://localhost:3000/auth/callback`
  - `https://YOUR-PREVIEW-OR-STAGING-DOMAIN/auth/callback`

בפרוד נשארים ה־URLs של הפרוד — אל תמחקו אותם בפרויקט הפרוד.

---

## 2. משתני סביבה ב־Vercel (Preview בלבד)

Vercel → Project → Settings → Environment Variables.

לכל משתנה: סמנו **Preview** בלבד (לא Production), אלא אם מצוין אחרת.

| משתנה | ערך |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL של Staging |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon של Staging |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role של Staging |
| `NEXT_PUBLIC_SITE_URL` | דומיין Preview (בלי `/` בסוף) — עדכנו אחרי deploy ראשון אם צריך |
| `CRON_SECRET` | מחרוזת אקראית **אחרת** מפרוד |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | אופציונלי בהתחלה; מומלץ מפתחות נפרדים (`npx web-push generate-vapid-keys`) |
| `CONTACT_SMTP_*` / `CONTACT_TO_EMAIL` | אופציונלי בסטגי׳ |

ודאו ש־Production עדיין מצביע לפרוד בלבד.

לאחר שינוי env — Redeploy ל־Preview (או PR חדש).

### מקומי מול Staging

העתיקו ל־`.env.local` את מפתחות ה־Staging (אל תשתמשו בפרוד לפיתוח עם מיגרציות ניסיוניות).

ראו גם [`.env.example`](../.env.example).

---

## 3. Seed מינימלי {#seed-מינימלי}

אחרי המיגרציות, ב־SQL Editor של Staging:

1. הריצו [`staging-seed.sql`](staging-seed.sql) — יוצר `synagogue-test` + מניין + מסכי בסיס.
2. צרו מנהל־על (למטה).

אין צורך להעתיק את כל נתוני הפרוד.

---

## 4. מנהל־על (system admin) {#מנהל-על-system-admin}

1. Staging → Authentication → Users → **Add user**  
   אימייל + סיסמה, סמנו **Auto Confirm User**.
2. SQL Editor:

```sql
insert into public.admin_users (user_id, role, display_name, must_change_password)
select id, 'system', 'מנהל מערכת', false
from auth.users
where email = 'YOUR_EMAIL@example.com'
on conflict (user_id) do update
set role = 'system', must_change_password = false, display_name = excluded.display_name;
```

3. התחברו ל־`/admin/login` ב־Preview / localhost עם אותו אימייל.
4. גבאים נוספים — דרך ממשק מנהל המערכת (כמו בפרוד).

---

## 5. זרימת עבודה יומיומית

1. פיתוח ב־branch.
2. מיגרציה חדשה → קודם SQL Editor של **Staging**.
3. עדכון [`supabase-migration-order.md`](supabase-migration-order.md) אם נוסף קובץ.
4. PR → Vercel Preview → בדיקה מול Staging (צ׳קליסט למטה).
5. אחרי אישור → merge → אותה מיגרציה ב־**Production** SQL Editor.
6. בדיקה קצרה בפרוד.

---

## 6. צ׳קליסט בדיקה אחרי Preview ראשון {#verify}

סמנו אחרי ההקמה הראשונה (ואחרי כל PR משמעותי):

### גישה והרשאות
- [ ] Preview נפתח בלי שגיאת build
- [ ] `/admin/login` מתחבר עם המשתמש של Staging (לא פרוד)
- [ ] אחרי לוגין מגיעים ל־`/admin` / מערכת / גבאי כצפוי
- [ ] אין גישה לנתוני פרוד (שמות בתי כנסת = רק Staging / `synagogue-test`)

### תצוגה ציבורית
- [ ] `/display?synagogueId=synagogue-test` (או המזהה שזרעתם) מציג מסך קיר
- [ ] `/m/display?synagogueId=synagogue-test` נטען במובייל
- [ ] החלפת מסכים בסבב עובדת (לפחות main / clock)

### גבאי
- [ ] `/admin/gabbai/synagogue-test` נטען (אחרי שיוך גבאי או כניסה כ־system)
- [ ] «מראה המסך» — רשימת מסכים נשמרת
- [ ] מתפללים — רשימה / הוספה בסיסית
- [ ] לוח שבת / מודעות — שמירה בלי שגיאת DB

### אימות שזה Staging
- [ ] ב־Supabase Staging → Table Editor רואים את השינויים שביצעתם ב־Preview
- [ ] ב־Supabase Production **אין** את אותן שורות ניסיון

### מיגרציה חדשה (חוזר)
- [ ] הקובץ רץ ב־Staging בלי שגיאה
- [ ] האפליקציה ב־Preview עובדת עם השינוי
- [ ] רק אז הורץ בפרוד

---

## פתרון תקלות נפוצות

| תסמין | בדיקה |
|---|---|
| לוגין נכשל / redirect לדומיין לא נכון | Site URL + Redirect URLs בפרויקט **Staging** |
| `missing_*_tables` / שגיאות schema | חסרה מיגרציה בסדר — ראו migration-order |
| העלאת לוגו נכשלת | `synagogue-logos-storage.sql` + הרשאות bucket |
| Preview נראה כמו פרוד | env של Preview עדיין מצביע לפרוד — תקנו וה־Redeploy |
| Cron 401 בסטגי׳ | `CRON_SECRET` חסר ב־Preview (בד״כ לא קריטי לסטגי׳) |

---

## מה לא כלול בהקמה הזו

- פרויקט Vercel נפרד (אפשר בעתיד)
- העתקת DB מלאה מפרוד
- Supabase CLI / GitHub Actions
- פיצ׳רים חדשים (למשל תורנויות) — תוכניות נפרדות
