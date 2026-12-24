-- נעילת גישה ישירה לכל הטבלאות, 24.12.2026.
-- להריץ פעם אחת במסד הקיים. הרצה חוזרת לא מזיקה, ולא משנה נתונים.
--
-- האתר ניגש למסד רק מהשרת, עם מפתח השרת. הדפדפן מקבל רק התחברות.
-- לכן אין צורך שהמפתח הציבורי יקרא או יכתוב טבלאות, חוץ מקריאה של
-- זמני תפילה והלכות שפורסמו (כבר מוגדר ב־policies.sql).
-- בלי הנעילה הזו, מי שמחזיק במפתח הציבורי יכול לקרוא ולשנות נתונים ישירות.

begin;

do $$
declare
  t text;
begin
  foreach t in array array[
    'synagogues',
    'minyanim',
    'minyan_display_screens',
    'minyan_prayers',
    'minyan_prayer_settings',
    'minyan_parasha_prayer_times',
    'minyan_shabbat_agenda_items',
    'synagogue_halacha_settings',
    'synagogue_bulletin_items',
    'synagogue_lesson_series',
    'synagogue_lessons',
    'lessons',
    'members',
    'donations',
    'seats',
    'prayer_schedules',
    'daily_halacha',
    'admin_users',
    'synagogue_admins',
    'congregants',
    'congregant_relations',
    'congregant_yahrzeits',
    'synagogue_memorial_settings',
    'synagogue_memorials',
    'aliyah_sessions',
    'aliyah_assignments',
    'minyan_aliyah_settings',
    'aliyah_chiyuv_events',
    'aliyah_plans',
    'aliyah_plan_slots',
    'aliyah_message_log',
    'congregant_service_prefs',
    'minyan_service_duty_settings',
    'service_duty_plans',
    'service_duty_plan_slots',
    'service_duty_actuals',
    'service_duty_message_log',
    'push_subscriptions',
    'push_messages',
    'admin_push_subscriptions',
    'system_announcements'
  ]
  loop
    if to_regclass('public.' || t) is null then
      raise notice 'דילוג, הטבלה לא קיימת: %', t;
    else
      execute format('alter table public.%I enable row level security', t);
    end if;
  end loop;
end $$;

commit;
