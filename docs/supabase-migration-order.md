# סדר הרצת מיגרציות Supabase (סביבה חדשה / Staging)

הרצה ב־**SQL Editor** של פרויקט Supabase, קובץ־קובץ לפי המספור למטה.  
רוב הקבצים idempotent (`if not exists` / `add column if not exists`), אבל **סדר מסכי התצוגה חשוב** — כל מיגרציית מסך מחליפה את ה־CHECK על `screen_key`.

## הדרך הקצרה: קובץ אחד

למסד חדש וריק מריצים רק את `supabase/full-migration.sql` — הוא כולל את כל הרשימה למטה. נוצר עם `npm run sql:full`; לא לערוך ידנית. הקובץ מקים מבנה בלבד, בלי נתונים.

## דלג בסביבה חדשה (חד־פעמיים / תחזוקת פרוד ישן)

| קובץ | למה לדלג |
|---|---|
| `daily-halacha-kitzur-migration.sql` | פונה לעמודה ישנה `halacha_date` ונכשל במסד חדש; התוכן שלו כבר ב־`schema.sql` |
| `truncate-daily-halacha.sql` | מרוקן הלכה — לא רלוונטי לסטגי׳ ריק |
| `truncate-daily-halacha-delete.sql` | כנ״ל |
| `minyan-prayers-fix-motsash-typo.sql` | תיקון נתונים בפרוד ישן |

`daily-halacha-drop-date-column.sql` — **כן להריץ** אחרי `schema.sql` (מסיר עמודה ישנה אם קיימת).

## סדר מומלץ

### 1. בסיס
1. `schema.sql` — הרחבות, טבלאות ישנות, `set_updated_at`
2. `policies.sql` — RLS בסיסי ללוח זמנים / הלכה
3. `daily-halacha-drop-date-column.sql`
4. (`daily-halacha-kitzur-migration.sql` — לדלג, ראו למעלה)
5. `multi-tenant.sql` — `synagogues`, `minyanim`, מסכים ראשוניים
6. `synagogue-halacha-settings-migration.sql` — משלים/מיישר הגדרות הלכה

### 2. Auth וניהול
7. `auth-admins-migration.sql`

### 3. מיקום, לוגו, עיצוב מניין
8. `synagogue-location-migration.sql`
9. `synagogue-logo-migration.sql`
10. `synagogue-logos-storage.sql` — דלי Storage
11. `minyanim-display-style-woodsilver-migration.sql`
12. `minyanim-royalblue-and-footer-migration.sql`
13. `minyanim-verybold-palette-migration.sql`
14. `minyanim-verybold-palette-burgundy-migration.sql`
15. `minyanim-display-font-migration.sql`
16. `minyanim-haftarah-minhag-migration.sql`
17. `minyanim-daily-learning-keys-migration.sql`
18. `minyan-schedule-times-list-migration.sql`
19. `minyan-schedule-zmanim-keys-migration.sql`
20. `minyan-donation-url-migration.sql`
21. `main-schedule-show-migration.sql`
22. `full-schedule-zmanim-keys-migration.sql`
23. `full-schedule-show-prayers-migration.sql`

### 4. תפילות מניין
24. `minyan-prayers-migration.sql`
25. `minyan-prayers-round-mode-migration.sql`
26. `minyan-prayers-parasha-migration.sql`
27. `minyan-prayers-selichot-migration.sql`
28. `minyan-prayers-lock-to-sunday-migration.sql`
29. `minyan-parasha-prayer-times-migration.sql`

### 5. מסכי תצוגה (לפי סדר הרחבת ה־CHECK)
30. `clock-and-omer-screens-migration.sql`
31. `daily-learning-screen-migration.sql`
32. `prayer-times-screen-migration.sql`
33. `shabbat-screen-migration.sql`
34. `bulletin-board-migration.sql`
35. `bulletin-board-schedule-migration.sql`
36. `full-schedule-screen-migration.sql`
37. `main-info-screen-migration.sql`
38. `netz-screen-migration.sql`
39. `fast-screen-migration.sql`
40. `lessons-screen-migration.sql`
41. `chanukah-screen-migration.sql`
42. `memorial-board-migration.sql` — כולל `memorial` ב־CHECK
43. `memorial-epithet-migration.sql`

### 6. לוח שבת, מודעות, שיעורים
44. `shabbat-agenda-migration.sql`
45. `shabbat-agenda-minyan-migration.sql`
46. `shabbat-agenda-occasion-day-migration.sql`
47. `synagogue-lessons-migration.sql`
48. `lessons-show-price-migration.sql`

### 7. מתפללים ועליות
49. `congregants-migration.sql`
50. `congregants-family-yahrzeit-migration.sql`
51. `congregant-yahrzeits-migration.sql`
52. `congregants-guest-migration.sql`
53. `congregants-registration-status-migration.sql`
54. `aliyot-migration.sql`
55. `aliyah-plan-migration.sql`
56. `aliyah-messages-migration.sql`
57. `service-duties-migration.sql` — תורנויות שבת + `serviceDuties` ב־CHECK של מסכים
58. `gabbai-query-indexes-migration.sql` — אינדקסים לשאילתות נפוצות בממשק הגבאי
59. `hub-minyan-migration.sql` — `is_unnamed` / `is_hub` + `allMinyanPrayers` ב־CHECK של מסכים
60. `family-parents-migration.sql` — אב/אם ב־`congregant_relations` (קישור דו־כיווני)

### 8. התראות ועדכוני מערכת
61. `push-notifications-migration.sql`
62. `system-announcements-migration.sql`
63. `system-announcements-source-hash-migration.sql`

### 9. שינויים לפי תאריך
64. `2026-12-23-display-styles-migration.sql` — «עתיק יומין», והסרת «עץ וכסף» ו«כחול מלכותי»
65. `2026-12-24-rls-migration.sql` — נעילת גישה ישירה לכל הטבלאות

## אחרי המיגרציות
1. Seed — ראו [`staging.md`](staging.md#seed-מינימלי) ו־[`staging-seed.sql`](staging-seed.sql)
2. מנהל־על — ראו [`staging.md`](staging.md#מנהל-על-system-admin)

## בדיקה מהירה שה־CHECK של מסכים מעודכן
אחרי סיום הרשימה, ב־SQL Editor:

```sql
select pg_get_constraintdef(oid)
from pg_constraint
where conrelid = 'public.minyan_display_screens'::regclass
  and contype = 'c'
  and conname like '%screen_key%';
```

צריך לכלול לפחות: `memorial`, `serviceDuties`, `allMinyanPrayers`, `chanukah`, `lessons`, `netz`, `fast`.

## קובץ חדש בעתיד
כשמוסיפים `supabase/*-migration.sql` חדש — קובץ אחד לכל סבב שינויים, בשם `YYYY-MM-DD-נושא-migration.sql`. להוסיף אותו **בסוף** המסמך הזה ובסוף `ORDER` ב־`scripts/list-staging-migrations.mjs`, להריץ `npm run sql:full` כדי לעדכן את הקובץ הגדול, ואז להריץ את הקובץ החדש קודם ב־Staging ואז בפרוד.
