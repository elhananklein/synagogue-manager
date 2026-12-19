-- Seed מינימלי ל־Staging (אחרי כל המיגרציות ב־supabase-migration-order.md).
-- מחליפים אימייל במקטע admin רק אחרי יצירת המשתמש ב־Authentication.

-- בית כנסת לבדיקות
insert into public.synagogues (id, name)
values ('synagogue-test', 'בית כנסת לבדיקות מערכת')
on conflict (id) do update set name = excluded.name;

insert into public.synagogue_halacha_settings (synagogue_id)
values ('synagogue-test')
on conflict (synagogue_id) do nothing;

-- מניין ראשי (אם עדיין אין)
insert into public.minyanim (synagogue_id, name, display_style, is_active)
select 'synagogue-test', 'מניין ראשי', 'classic', true
where not exists (
  select 1 from public.minyanim m where m.synagogue_id = 'synagogue-test'
);

-- מסכי תצוגה בסיסיים למניין הראשון (בלי כפילות)
insert into public.minyan_display_screens (minyan_id, screen_key, sort_order, duration_seconds, enabled)
select m.id, v.screen_key, v.sort_order, v.duration_seconds, true
from public.minyanim m
cross join (
  values
    ('main', 1, 20),
    ('clock', 2, 15),
    ('halacha', 3, 18),
    ('shabbat', 4, 20),
    ('memorial', 5, 20)
) as v(screen_key, sort_order, duration_seconds)
where m.synagogue_id = 'synagogue-test'
  and not exists (
    select 1
    from public.minyan_display_screens s
    where s.minyan_id = m.id and s.screen_key = v.screen_key
  );

-- מנהל־על: אחרי Authentication → Users → Add user (Auto Confirm),
-- החליפו את האימייל והריצו:
--
-- insert into public.admin_users (user_id, role, display_name, must_change_password)
-- select id, 'system', 'מנהל מערכת', false
-- from auth.users
-- where email = 'CHANGE_ME@example.com'
-- on conflict (user_id) do update
-- set role = 'system', must_change_password = false, display_name = excluded.display_name;
