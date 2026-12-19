-- מניין מבואה (מרכז) + מניין פנימי ללא שם + מסך תפילות מרוכז.

alter table public.minyanim
  add column if not exists is_unnamed boolean not null default false;

alter table public.minyanim
  add column if not exists is_hub boolean not null default false;

-- לכל בית כנסת לכל היותר מניין־מבואה אחד
create unique index if not exists idx_minyanim_one_hub_per_synagogue
  on public.minyanim (synagogue_id)
  where is_hub = true;

-- מניין פנימי לבתי כנסת שעדיין בלי מניין כלל
insert into public.minyanim (synagogue_id, name, display_style, is_active, is_unnamed, is_hub)
select s.id, '', 'classic', true, true, false
from public.synagogues s
where not exists (
  select 1 from public.minyanim m where m.synagogue_id = s.id
);

-- מסכים ברירת־מחדל למניינים הפנימיים שנוצרו עכשיו
insert into public.minyan_display_screens (minyan_id, screen_key, sort_order, duration_seconds, enabled)
select m.id, v.screen_key, v.sort_order, v.duration_seconds, true
from public.minyanim m
cross join (
  values
    ('main', 1, 20),
    ('clock', 2, 15),
    ('halacha', 3, 18),
    ('memorial', 4, 20)
) as v(screen_key, sort_order, duration_seconds)
where m.is_unnamed = true
  and not exists (
    select 1 from public.minyan_display_screens s where s.minyan_id = m.id
  );

-- מסך allMinyanPrayers ב־CHECK
alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in (
    'main',
    'mainInfo',
    'clock',
    'omer',
    'fast',
    'halacha',
    'dailyLearning',
    'prayerTimes',
    'shabbat',
    'bulletin',
    'fullSchedule',
    'netz',
    'lessons',
    'chanukah',
    'memorial',
    'serviceDuties',
    'allMinyanPrayers'
  ));

comment on column public.minyanim.is_unnamed is
  'מניין פנימי בלי שם גלוי — בית הכנסת מתנהג כמניין יחיד עד שהגבאי נותן שם';
comment on column public.minyanim.is_hub is
  'מניין מבואה/מרכז — מציג בין השאר את מסך התפילות המרוכז מכל האולמות';
