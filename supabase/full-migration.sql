-- הקמת מסד נתונים מלא — כל המיגרציות בקובץ אחד.
-- נוצר אוטומטית על ידי: npm run sql:full. לא לערוך ידנית.
--
-- רק למסד Supabase חדש וריק: מדביקים ב-SQL Editor ומריצים פעם אחת.
-- במסד שכבר יש בו טבלאות הקובץ עוצר מיד ולא משנה כלום.
-- הקובץ יוצר מבנה בלבד. הנתונים (בתי כנסת, מתפללים, הלכות, משתמשים, תמונות) מועברים בנפרד.

begin;

do $guard$
begin
  if to_regclass('public.synagogues') is not null then
    raise exception 'המסד הזה כבר מוקם. full-migration.sql מיועד למסד חדש וריק בלבד.';
  end if;
end
$guard$;

-- ===== 1/64 · schema.sql =====

-- Enable useful extension
create extension if not exists "pgcrypto";

-- Members of the synagogue community
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  hebrew_name text,
  phone text,
  email text unique,
  street_address text,
  city text default 'ירושלים',
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prayer schedule by date and prayer type
create table if not exists public.prayer_schedules (
  id uuid primary key default gen_random_uuid(),
  schedule_date date not null,
  prayer_type text not null check (prayer_type in ('שחרית', 'מנחה', 'ערבית', 'מוסף')),
  prayer_time time not null,
  minyan_label text,
  notes text,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_prayer_schedules_date on public.prayer_schedules (schedule_date);

-- Daily halacha content shown publicly
create table if not exists public.daily_halacha (
  id uuid primary key default gen_random_uuid(),
  display_day integer not null,
  title text not null,
  content text not null,
  full_text text,
  summary_text text,
  source_key text not null default 'manual',
  source text,
  book_name text,
  chapter_number integer,
  section_number integer,
  topic text,
  published boolean not null default false,
  created_by uuid references public.members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_key, display_day)
);

-- Torah lessons and events
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  lesson_title text not null,
  speaker_name text not null,
  lesson_date date not null,
  start_time time not null,
  end_time time,
  location text default 'בית הכנסת',
  category text default 'שיעור',
  notes text,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Donation records
create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  donor_member_id uuid references public.members(id),
  donor_name text,
  amount numeric(10,2) not null check (amount > 0),
  currency text not null default 'ILS',
  donation_date date not null default current_date,
  donation_type text default 'כללי',
  dedication text,
  payment_method text default 'מזומן',
  receipt_number text unique,
  created_at timestamptz not null default now()
);

-- Seat assignments for holidays / regular seats
create table if not exists public.seats (
  id uuid primary key default gen_random_uuid(),
  seat_code text not null unique,
  section_name text not null,
  seat_type text default 'קבוע',
  assigned_member_id uuid references public.members(id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Basic trigger for updated_at maintenance
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_members_updated_at on public.members;
create trigger trg_members_updated_at
before update on public.members
for each row execute function public.set_updated_at();

drop trigger if exists trg_prayer_schedules_updated_at on public.prayer_schedules;
create trigger trg_prayer_schedules_updated_at
before update on public.prayer_schedules
for each row execute function public.set_updated_at();

drop trigger if exists trg_daily_halacha_updated_at on public.daily_halacha;
create trigger trg_daily_halacha_updated_at
before update on public.daily_halacha
for each row execute function public.set_updated_at();

drop trigger if exists trg_lessons_updated_at on public.lessons;
create trigger trg_lessons_updated_at
before update on public.lessons
for each row execute function public.set_updated_at();

drop trigger if exists trg_seats_updated_at on public.seats;
create trigger trg_seats_updated_at
before update on public.seats
for each row execute function public.set_updated_at();

-- ===== 2/64 · policies.sql =====

-- Public read access for published content (homepage)
-- If you already manage RLS differently, adjust accordingly.

alter table public.prayer_schedules enable row level security;
alter table public.daily_halacha enable row level security;

drop policy if exists "public_read_published_prayer_schedules" on public.prayer_schedules;
create policy "public_read_published_prayer_schedules"
on public.prayer_schedules
for select
to anon
using (published = true);

drop policy if exists "public_read_published_daily_halacha" on public.daily_halacha;
create policy "public_read_published_daily_halacha"
on public.daily_halacha
for select
to anon
using (published = true);

-- ===== 3/64 · daily-halacha-drop-date-column.sql =====

-- Remove legacy date-based scheduling column from daily_halacha.
alter table public.daily_halacha
drop constraint if exists daily_halacha_halacha_date_key;

alter table public.daily_halacha
drop column if exists halacha_date;

-- ===== 4/64 · multi-tenant.sql =====

-- Multi-synagogue management model

create table if not exists public.synagogues (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.minyanim (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  name text not null,
  display_style text not null default 'classic' check (display_style in ('classic', 'modern', 'minimal', 'woodSilver')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_minyanim_synagogue_id on public.minyanim(synagogue_id);

create table if not exists public.synagogue_halacha_settings (
  synagogue_id text primary key references public.synagogues(id) on delete cascade,
  start_date date not null default current_date,
  source_key text not null default 'kitzur_shulchan_arukh',
  display_mode text not null default 'summary' check (display_mode in ('summary', 'full')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.minyan_prayer_settings (
  id uuid primary key default gen_random_uuid(),
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  prayer_type text not null check (prayer_type in ('שחרית', 'מנחה', 'ערבית')),
  mode text not null default 'fixed' check (mode in ('fixed', 'relative')),
  fixed_time time,
  zman_anchor text,
  offset_minutes integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(minyan_id, prayer_type)
);

create table if not exists public.minyan_display_screens (
  id uuid primary key default gen_random_uuid(),
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  screen_key text not null check (screen_key in ('main', 'clock', 'halacha', 'dailyLearning', 'prayerTimes')),
  sort_order integer not null default 0,
  duration_seconds integer not null default 20 check (duration_seconds between 5 and 600),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(minyan_id, screen_key)
);

create table if not exists public.minyan_prayers (
  id uuid primary key default gen_random_uuid(),
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  category text not null check (category in ('weekday', 'shabbat')),
  prayer_type text not null check (prayer_type in ('סליחות', 'שחרית', 'מנחה', 'ערבית', 'מנחה ערב שבת', 'שחרית שבת', 'מנחה שבת', 'ערבית מוצ''ש')),
  days_of_week smallint[] not null default '{}'::smallint[],
  mode text not null default 'fixed' check (mode in ('fixed', 'relative')),
  fixed_time time,
  zman_anchor text,
  offset_minutes integer,
  round_mode text not null default 'none' check (round_mode in ('none', 'up', 'down')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_synagogues_updated_at on public.synagogues;
create trigger trg_synagogues_updated_at
before update on public.synagogues
for each row execute function public.set_updated_at();

drop trigger if exists trg_minyanim_updated_at on public.minyanim;
create trigger trg_minyanim_updated_at
before update on public.minyanim
for each row execute function public.set_updated_at();

drop trigger if exists trg_synagogue_halacha_settings_updated_at on public.synagogue_halacha_settings;
create trigger trg_synagogue_halacha_settings_updated_at
before update on public.synagogue_halacha_settings
for each row execute function public.set_updated_at();

drop trigger if exists trg_minyan_prayer_settings_updated_at on public.minyan_prayer_settings;
create trigger trg_minyan_prayer_settings_updated_at
before update on public.minyan_prayer_settings
for each row execute function public.set_updated_at();

drop trigger if exists trg_minyan_display_screens_updated_at on public.minyan_display_screens;
create trigger trg_minyan_display_screens_updated_at
before update on public.minyan_display_screens
for each row execute function public.set_updated_at();

drop trigger if exists trg_minyan_prayers_updated_at on public.minyan_prayers;
create trigger trg_minyan_prayers_updated_at
before update on public.minyan_prayers
for each row execute function public.set_updated_at();

-- ===== 5/64 · synagogue-halacha-settings-migration.sql =====

-- Per-synagogue halacha settings: start date, source, and display mode.
create table if not exists public.synagogue_halacha_settings (
  synagogue_id text primary key references public.synagogues(id) on delete cascade,
  start_date date not null default current_date,
  source_key text not null default 'kitzur_shulchan_arukh',
  display_mode text not null default 'summary',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.synagogue_halacha_settings
drop constraint if exists synagogue_halacha_settings_display_mode_check;

alter table public.synagogue_halacha_settings
add constraint synagogue_halacha_settings_display_mode_check
check (display_mode in ('summary', 'full'));

insert into public.synagogue_halacha_settings (synagogue_id)
select s.id
from public.synagogues s
on conflict (synagogue_id) do nothing;

drop trigger if exists trg_synagogue_halacha_settings_updated_at on public.synagogue_halacha_settings;
create trigger trg_synagogue_halacha_settings_updated_at
before update on public.synagogue_halacha_settings
for each row execute function public.set_updated_at();

-- ===== 6/64 · auth-admins-migration.sql =====

-- הזדהות והרשאות לממשק הניהול (אימייל+סיסמה דרך Supabase Auth)
-- שתי טבלאות: admin_users (תפקיד + דגל החלפת סיסמה) ו-synagogue_admins (איזה גבאי מנהל איזה בית כנסת)

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('system', 'gabbai')),
  display_name text,
  must_change_password boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.synagogue_admins (
  user_id uuid not null references auth.users(id) on delete cascade,
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, synagogue_id)
);

create index if not exists idx_synagogue_admins_synagogue on public.synagogue_admins(synagogue_id);
create index if not exists idx_synagogue_admins_user on public.synagogue_admins(user_id);

drop trigger if exists trg_admin_users_updated_at on public.admin_users;
create trigger trg_admin_users_updated_at
before update on public.admin_users
for each row execute function public.set_updated_at();

-- RLS: הכל נעול. השרת ניגש עם service role (עוקף RLS). משתמש מאומת רשאי לקרוא רק את השורה שלו.
alter table public.admin_users enable row level security;
alter table public.synagogue_admins enable row level security;

drop policy if exists admin_users_self_read on public.admin_users;
create policy admin_users_self_read on public.admin_users
  for select using (auth.uid() = user_id);

drop policy if exists synagogue_admins_self_read on public.synagogue_admins;
create policy synagogue_admins_self_read on public.synagogue_admins
  for select using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- אתחול מנהל-העל הראשון (פעם אחת):
-- 1) Supabase Dashboard → Authentication → Users → Add user
--    אימייל + סיסמה, וסמן "Auto Confirm User".
-- 2) הרץ את ה-INSERT למטה אחרי החלפת האימייל האמיתי שלך.
--    זה מגדיר תפקיד system ומבטל חובת החלפת סיסמה (למנהל אין סיסמה זמנית).
--
-- insert into public.admin_users (user_id, role, display_name, must_change_password)
-- select id, 'system', 'מנהל מערכת', false
-- from auth.users
-- where email = 'CHANGE_ME@example.com'
-- on conflict (user_id) do update set role = 'system', must_change_password = false;
--
-- איפוס עצמי ("שכחתי סיסמה"):
-- Authentication → URL Configuration → Redirect URLs:
--   http://localhost:3000/auth/callback
--   https://YOUR_DOMAIN/auth/callback
-- בפרוד מומלץ SMTP מותאם (Authentication → SMTP) כדי שמיילי האיפוס יגיעו.
-- ─────────────────────────────────────────────────────────────────────────────

-- ===== 7/64 · synagogue-location-migration.sql =====

-- מיקום ומנהג פר-בית-כנסת: זמני היום, כניסת/יציאת שבת יחושבו לפי הנקודה בפועל
-- (במקום ירושלים הקבועה). בתי כנסת ללא מיקום ימשיכו לקבל ברירת מחדל של ירושלים בקוד.

alter table public.synagogues
  add column if not exists locality text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists elevation integer,
  add column if not exists timezone text not null default 'Asia/Jerusalem',
  -- מנהג שבת:
  add column if not exists candle_lighting_minutes integer not null default 40,
  add column if not exists havdalah_mode text not null default 'tzeit'
    check (havdalah_mode in ('tzeit', 'minutes')),
  add column if not exists havdalah_minutes integer not null default 72;

-- ולידציה בסיסית לטווחי קואורדינטות (כשקיים ערך)
alter table public.synagogues
  drop constraint if exists synagogues_latitude_range;
alter table public.synagogues
  add constraint synagogues_latitude_range
  check (latitude is null or (latitude >= -90 and latitude <= 90));

alter table public.synagogues
  drop constraint if exists synagogues_longitude_range;
alter table public.synagogues
  add constraint synagogues_longitude_range
  check (longitude is null or (longitude >= -180 and longitude <= 180));

alter table public.synagogues
  drop constraint if exists synagogues_candle_minutes_range;
alter table public.synagogues
  add constraint synagogues_candle_minutes_range
  check (candle_lighting_minutes >= 0 and candle_lighting_minutes <= 120);

alter table public.synagogues
  drop constraint if exists synagogues_havdalah_minutes_range;
alter table public.synagogues
  add constraint synagogues_havdalah_minutes_range
  check (havdalah_minutes >= 0 and havdalah_minutes <= 120);

-- ===== 8/64 · synagogue-logo-migration.sql =====

-- לוגו בית הכנסת: משמש כאייקון האפליקציה בשולחן העבודה (ושימושים נוספים בהמשך).

alter table public.synagogues
  add column if not exists logo_url text,
  add column if not exists logo_updated_at timestamptz;

-- ===== 9/64 · synagogue-logos-storage.sql =====

-- דלי ללוגו בתי הכנסת. השרת יוצר אותו גם לבד אם יש הרשאה;
-- אם ההעלאה נכשלת ב-Vercel, הריצו את זה ב-Supabase.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'synagogue-logos',
  'synagogue-logos',
  false,
  8388608,
  array['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream']
)
on conflict (id) do nothing;

-- ===== 10/64 · minyanim-display-style-woodsilver-migration.sql =====

-- Allow the new woodSilver display style in existing databases.
alter table public.minyanim
drop constraint if exists minyanim_display_style_check;

alter table public.minyanim
add constraint minyanim_display_style_check
check (display_style in ('classic', 'modern', 'minimal', 'woodSilver'));

-- ===== 11/64 · minyanim-royalblue-and-footer-migration.sql =====

-- Add the new "royalBlue" display style and a free-text footer for displays.

-- 1) Allow the royalBlue display style.
alter table public.minyanim
drop constraint if exists minyanim_display_style_check;

alter table public.minyanim
add constraint minyanim_display_style_check
check (display_style in ('classic', 'modern', 'minimal', 'woodSilver', 'royalBlue'));

-- 2) Free-text footer shown at the bottom of the display (currently rendered in royalBlue).
alter table public.minyanim
add column if not exists display_footer_text text;

-- ===== 12/64 · minyanim-verybold-palette-migration.sql =====

-- סגנון «בולט מאוד» + פלטת צבעים נפרדת מהפריסה (כרגע בשימוש בסגנון הזה בלבד).

alter table public.minyanim
drop constraint if exists minyanim_display_style_check;

alter table public.minyanim
add constraint minyanim_display_style_check
check (display_style in ('classic', 'modern', 'minimal', 'woodSilver', 'royalBlue', 'veryBold'));

alter table public.minyanim
add column if not exists display_palette text;

alter table public.minyanim
drop constraint if exists minyanim_display_palette_check;

alter table public.minyanim
add constraint minyanim_display_palette_check
check (display_palette is null or display_palette in ('inkIvory', 'azureGold'));

-- ===== 13/64 · minyanim-verybold-palette-burgundy-migration.sql =====

-- פלטה נוספת ל«בולט מאוד»: בורדו קלאסי (צבעי classic, בלי לשנות את סגנון classic).

alter table public.minyanim
drop constraint if exists minyanim_display_palette_check;

alter table public.minyanim
add constraint minyanim_display_palette_check
check (display_palette is null or display_palette in ('inkIvory', 'azureGold', 'classicBurgundy'));

-- ===== 14/64 · minyanim-display-font-migration.sql =====

-- פונט תצוגה לבחירת הגבאי (קיר + מובייל). ברירת מחדל: Heebo.

alter table public.minyanim
add column if not exists display_font text;

alter table public.minyanim
drop constraint if exists minyanim_display_font_check;

alter table public.minyanim
add constraint minyanim_display_font_check
check (display_font is null or display_font in ('heebo', 'bonaNova', 'david', 'arial'));

-- ===== 15/64 · minyanim-haftarah-minhag-migration.sql =====

-- מנהג הפטרה פר-מניין: אשכנזי / ספרדי / חב״ד.

alter table public.minyanim
add column if not exists haftarah_minhag text;

alter table public.minyanim
drop constraint if exists minyanim_haftarah_minhag_check;

alter table public.minyanim
add constraint minyanim_haftarah_minhag_check
check (haftarah_minhag is null or haftarah_minhag in ('ashkenazi', 'sephardi', 'chabad'));

-- ===== 16/64 · minyanim-daily-learning-keys-migration.sql =====

-- בחירת אילו ספרי לימוד יומי להציג במסך הלימוד היומי.
-- NULL = כל הספרים שבקטלוג. מערך (גם ריק) = בחירה מפורשת של הגבאי.
alter table public.minyanim
  add column if not exists daily_learning_keys text[];

comment on column public.minyanim.daily_learning_keys is
  'מפתחות ספרי לימוד יומי (Hebcal) להצגה במסך הלימוד היומי. NULL = כל הספרים.';

-- ===== 17/64 · minyan-schedule-times-list-migration.sql =====

-- מה להציג בלוח "זמני היום ותפילות" במסך הראשי: כולל זמני היום (זמנים הלכתיים) או רק תפילות
alter table public.minyanim add column if not exists schedule_times_list text not null default 'all';

alter table public.minyanim drop constraint if exists minyanim_schedule_times_list_check;

alter table public.minyanim
  add constraint minyanim_schedule_times_list_check check (schedule_times_list in ('all', 'prayers_only'));

comment on column public.minyanim.schedule_times_list is 'all = זמני היום + תפילות; prayers_only = רק תפילות בלוח המסך';

-- ===== 18/64 · minyan-schedule-zmanim-keys-migration.sql =====

-- בחירת אילו זמני יום (זמנים הלכתיים) להציג בלוח "זמני היום ותפילות" במסך הראשי.
-- NULL = ברירת המחדל של המערכת (7 הזמנים ההיסטוריים). מערך ריק אינו נשמר (יטופל כברירת מחדל).
alter table public.minyanim
  add column if not exists schedule_zmanim_keys text[];

comment on column public.minyanim.schedule_zmanim_keys is
  'מפתחות זמנים הלכתיים (Hebcal) להצגה בלוח המסך הראשי. NULL = ברירת מחדל.';

-- ===== 19/64 · minyan-donation-url-migration.sql =====

-- קישור לתרומה לכל מניין בנפרד. ריק = משתמשים בקישור הכללי של בית הכנסת (synagogues.donation_url).

alter table public.minyanim
  add column if not exists donation_url text;

comment on column public.minyanim.donation_url is
  'קישור לתרומה של המניין. גובר על synagogues.donation_url בהודעות לעולים. ריק = הקישור של בית הכנסת';

-- ===== 20/64 · main-schedule-show-migration.sql =====

-- מסך ראשי: מה להציג ברשימת הזמנים (תפילות / שיעורים).
-- זמני היום נשארים ב־schedule_times_list (all / prayers_only).

alter table public.minyanim
  add column if not exists schedule_show_prayers boolean not null default true;

alter table public.minyanim
  add column if not exists schedule_show_lessons boolean not null default false;

comment on column public.minyanim.schedule_show_prayers is
  'מסך ראשי: להציג תפילות ברשימת הזמנים';

comment on column public.minyanim.schedule_show_lessons is
  'מסך ראשי: להציג שיעורים ברשימת הזמנים (בלי מחיר)';

-- ===== 21/64 · full-schedule-zmanim-keys-migration.sql =====

-- בחירה נפרדת של זמני היום למסך «לוח זמנים מלא», לכל מניין.
-- NULL = כמו במסך הראשי (schedule_zmanim_keys). מערך ריק = רק תפילות.

alter table public.minyanim
  add column if not exists full_schedule_zmanim_keys text[];

comment on column public.minyanim.full_schedule_zmanim_keys is
  'זמני היום למסך «לוח זמנים מלא». NULL = כמו במסך הראשי; מערך ריק = רק תפילות';

-- ===== 22/64 · full-schedule-show-prayers-migration.sql =====

-- האם מסך «לוח זמנים מלא» מציג גם תפילות, או רק את זמני היום. לכל מניין.

alter table public.minyanim
  add column if not exists full_schedule_show_prayers boolean not null default true;

comment on column public.minyanim.full_schedule_show_prayers is
  'מסך «לוח זמנים מלא»: true = תפילות וזמנים; false = רק זמני היום';

-- ===== 23/64 · minyan-prayers-migration.sql =====

-- Run this on existing projects to support multiple prayers per minyan
-- with weekday multi-select and separate Shabbat prayers.

create table if not exists public.minyan_prayers (
  id uuid primary key default gen_random_uuid(),
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  category text not null check (category in ('weekday', 'shabbat')),
  prayer_type text not null check (prayer_type in ('סליחות', 'שחרית', 'מנחה', 'ערבית', 'מנחה ערב שבת', 'שחרית שבת', 'מנחה שבת', 'ערבית מוצ''ש')),
  days_of_week smallint[] not null default '{}'::smallint[],
  mode text not null default 'fixed' check (mode in ('fixed', 'relative')),
  fixed_time time,
  zman_anchor text,
  offset_minutes integer,
  round_mode text not null default 'none' check (round_mode in ('none', 'up', 'down')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_minyan_prayers_updated_at on public.minyan_prayers;
create trigger trg_minyan_prayers_updated_at
before update on public.minyan_prayers
for each row execute function public.set_updated_at();

-- ===== 24/64 · minyan-prayers-round-mode-migration.sql =====

-- Add 5-minute rounding mode for relative prayer times.
alter table public.minyan_prayers
add column if not exists round_mode text not null default 'none';

alter table public.minyan_prayers
drop constraint if exists minyan_prayers_round_mode_check;

alter table public.minyan_prayers
add constraint minyan_prayers_round_mode_check
check (round_mode in ('none', 'up', 'down'));

-- ===== 25/64 · minyan-prayers-parasha-migration.sql =====

-- זמני תפילה "לפי פרשה" (ימי א׳–ה׳ בלבד במסך; שבת ללא שינוי)
alter table public.minyan_prayers drop constraint if exists minyan_prayers_mode_check;
alter table public.minyan_prayers
  add constraint minyan_prayers_mode_check check (mode in ('fixed', 'relative', 'parasha'));

alter table public.minyan_prayers add column if not exists parasha_key text;

comment on column public.minyan_prayers.parasha_key is 'מפתח פרשה כפי שמוחזר מ־Hebcal (עברית), רלוונטי כש־mode = parasha';

-- ===== 26/64 · minyan-prayers-selichot-migration.sql =====

-- סליחות כסוג תפילה בימי חול (לפני שחרית).

alter table public.minyan_prayers
drop constraint if exists minyan_prayers_prayer_type_check;

alter table public.minyan_prayers
add constraint minyan_prayers_prayer_type_check
check (prayer_type in (
  'סליחות',
  'שחרית',
  'מנחה',
  'ערבית',
  'מנחה ערב שבת',
  'שחרית שבת',
  'מנחה שבת',
  'ערבית מוצ''ש'
));

-- ===== 27/64 · minyan-prayers-lock-to-sunday-migration.sql =====

-- זמן מנחה/ערבית יחסית לזמן היום, קבוע לפי יום ראשון לכל השבוע.
alter table public.minyan_prayers
  add column if not exists lock_to_sunday boolean not null default false;

comment on column public.minyan_prayers.lock_to_sunday is
  'כש-mode = relative: לחשב לפי זמני יום ראשון ולהציג אותו זמן בכל ימות השבוע';

-- ===== 28/64 · minyan-parasha-prayer-times-migration.sql =====

-- קטלוג מנחה/ערבית לפי פרשה (כולל חול המועד), לכל מניין בנפרד.
create table if not exists public.minyan_parasha_prayer_times (
  id uuid primary key default gen_random_uuid(),
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  parasha_key text not null,
  mincha_time time,
  maariv_time time,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (minyan_id, parasha_key)
);

create index if not exists minyan_parasha_prayer_times_minyan_id_idx
  on public.minyan_parasha_prayer_times (minyan_id);

comment on table public.minyan_parasha_prayer_times is
  'זמני מנחה וערבית לפי פרשת שבוע / חול המועד, ברמת מניין';

-- ===== 29/64 · clock-and-omer-screens-migration.sql =====

-- מסך שעון חדש (clock) + שינוי שם מסך ספירת העומר מ-clock ל-omer

alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

update public.minyan_display_screens
set screen_key = 'omer'
where screen_key = 'clock';

insert into public.minyan_display_screens (minyan_id, screen_key, sort_order, duration_seconds, enabled)
select
  m.id,
  'clock',
  coalesce(x.max_sort, 0) + 1,
  15,
  true
from public.minyanim m
left join (
  select minyan_id, max(sort_order) as max_sort
  from public.minyan_display_screens
  group by minyan_id
) x on x.minyan_id = m.id
where not exists (
  select 1
  from public.minyan_display_screens s
  where s.minyan_id = m.id
    and s.screen_key = 'clock'
);

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in (
    'main',
    'mainInfo',
    'clock',
    'omer',
    'halacha',
    'dailyLearning',
    'prayerTimes',
    'shabbat',
    'bulletin',
    'fullSchedule'
  ));

-- ===== 30/64 · daily-learning-screen-migration.sql =====

-- Allow "לימוד יומי" rotator screen (Hebcal daily learning overview).
alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in ('main', 'clock', 'halacha', 'dailyLearning'));

-- ===== 31/64 · prayer-times-screen-migration.sql =====

-- Allow "זמני תפילות" rotator screen (today's prayer times only).
alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in ('main', 'clock', 'halacha', 'dailyLearning', 'prayerTimes'));

-- ===== 32/64 · shabbat-screen-migration.sql =====

-- Allow "שבת" rotator screen (parasha, candle lighting, havdalah, Shabbat prayer times).
alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in ('main', 'mainInfo', 'clock', 'halacha', 'dailyLearning', 'prayerTimes', 'shabbat'));

-- ===== 33/64 · bulletin-board-migration.sql =====

-- לוח מודעות — הודעות טקסט או תמונה לכל בית כנסת

create table if not exists public.synagogue_bulletin_items (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  kind text not null check (kind in ('text', 'image')),
  title text,
  body_text text,
  image_url text,
  sort_order integer not null default 0,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_synagogue_bulletin_items_synagogue
  on public.synagogue_bulletin_items (synagogue_id, sort_order);

drop trigger if exists trg_synagogue_bulletin_items_updated_at on public.synagogue_bulletin_items;
create trigger trg_synagogue_bulletin_items_updated_at
before update on public.synagogue_bulletin_items
for each row execute function public.set_updated_at();

-- מסך «לוח מודעות» ברוטator
alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in ('main', 'mainInfo', 'clock', 'halacha', 'dailyLearning', 'prayerTimes', 'shabbat', 'bulletin'));

-- ===== 34/64 · bulletin-board-schedule-migration.sql =====

-- תאריכי הצגה ללוח מודעות: מ- / עד- (כולל). לאחר עבר תאריך הסיום — ההודעה נמחקת.

alter table public.synagogue_bulletin_items
  add column if not exists display_from date not null default current_date,
  add column if not exists display_until date not null default (current_date + interval '30 days');

create index if not exists idx_synagogue_bulletin_items_schedule
  on public.synagogue_bulletin_items (synagogue_id, display_from, display_until);

-- ===== 35/64 · full-schedule-screen-migration.sql =====

-- מסך «לוח זמנים מלא» ברוטator (אריחים מכל זמני הרשימה המתגלגלת)

alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in (
    'main',
    'mainInfo',
    'clock',
    'halacha',
    'dailyLearning',
    'prayerTimes',
    'shabbat',
    'bulletin',
    'fullSchedule'
  ));

-- ===== 36/64 · main-info-screen-migration.sql =====

-- Allow "מידע מרכזי" rotator screen (centered, enlarged copy of the main screen's right-side content).
alter table public.minyan_display_screens
  drop constraint if exists minyan_display_screens_screen_key_check;

alter table public.minyan_display_screens
  add constraint minyan_display_screens_screen_key_check
  check (screen_key in ('main', 'mainInfo', 'clock', 'halacha', 'dailyLearning', 'prayerTimes'));

-- ===== 37/64 · netz-screen-migration.sql =====

-- מסך «לוח הנץ»: ספירה לאחור עד הנץ, ואז «הנץ היה לפני» לעשר דקות.
-- המסך לא נוסף אוטומטית למניינים קיימים — הגבאי מדליק אותו במראה המסך.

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
    'netz'
  ));

-- ===== 38/64 · fast-screen-migration.sql =====

-- מסך «צום» ברוטator — מוצג רק בצום ציבורי (לא יום כיפור)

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
    'fullSchedule'
  ));

-- ===== 39/64 · lessons-screen-migration.sql =====

-- מסך «שיעורים» ברוטטור — הגבאי מדליק במראה המסך.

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
    'lessons'
  ));

-- ===== 40/64 · chanukah-screen-migration.sql =====

-- מסך «חנוכה» ברוטטור — מוצג רק מערב חנוכה עד נר שמיני כשהגבאי מדליק אותו.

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
    'chanukah'
  ));

-- ===== 41/64 · memorial-board-migration.sql =====

-- לוח הנצחות 4×3: הגדרות, הזמנות, ומסך קיר memorial (מופעל אצל כל המניינים).

create table if not exists public.synagogue_memorial_settings (
  synagogue_id text primary key references public.synagogues(id) on delete cascade,
  price_per_cell_per_day numeric(12, 2) not null default 0,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.synagogue_memorials (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'awaiting_payment', 'active', 'rejected', 'cancelled')),
  display_from date not null,
  display_until date not null,
  honoree_names text not null default '',
  epithet text not null default '',
  death_dates jsonb not null default '[]'::jsonb,
  cell_indexes integer[] not null,
  cell_count integer not null,
  days_count integer not null,
  unit_price numeric(12, 2) not null,
  total_price numeric(12, 2) not null,
  inscription_prefix text not null default 'לע״נ',
  template_key text,
  requester_name text not null default '',
  requester_phone text not null default '',
  requester_email text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  activated_at timestamptz,
  approved_by text,
  constraint synagogue_memorials_date_range check (display_until >= display_from),
  constraint synagogue_memorials_cell_count check (cell_count >= 1 and cell_count <= 12)
);

create index if not exists idx_synagogue_memorials_synagogue_status
  on public.synagogue_memorials (synagogue_id, status);

create index if not exists idx_synagogue_memorials_synagogue_dates
  on public.synagogue_memorials (synagogue_id, display_from, display_until);

create index if not exists idx_synagogue_memorials_active_today
  on public.synagogue_memorials (synagogue_id, display_from, display_until)
  where status = 'active';

alter table public.synagogue_memorial_settings enable row level security;
alter table public.synagogue_memorials enable row level security;

comment on table public.synagogue_memorial_settings is
  'מחיר משבצת ליום והפעלת הזמנות הנצחה — נקבע ע״י הגבאי';
comment on table public.synagogue_memorials is
  'הזמנות לוח הנצחות 4×3; active מוצג על הקיר בטווח התאריכים';

-- מסך memorial ברוטטור הקיר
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
    'memorial'
  ));

-- הוספה לכל מניין קיים (enabled) — בלי כפילות
insert into public.minyan_display_screens (minyan_id, screen_key, sort_order, duration_seconds, enabled)
select
  m.id,
  'memorial',
  coalesce((select max(s.sort_order) from public.minyan_display_screens s where s.minyan_id = m.id), 0) + 1,
  20,
  true
from public.minyanim m
where not exists (
  select 1 from public.minyan_display_screens s
  where s.minyan_id = m.id and s.screen_key = 'memorial'
);

-- ===== 42/64 · memorial-epithet-migration.sql =====

-- כיתוב קצר אופציונלי להנצחה (עד ~20 תווים באפליקציה)
alter table public.synagogue_memorials
  add column if not exists epithet text not null default '';

-- ===== 43/64 · shabbat-agenda-migration.sql =====

-- לוח זמנים / סדר יום לשבת — גרסה ראשונה (ברמת בית כנסת).
-- הוחלף ב־shabbat-agenda-minyan-migration.sql (ברמת מניין + העתקת נתונים).
-- אין צורך להריץ קובץ זה בסביבות חדשות אם מריצים ישירות את מיגרציית המניין.

create table if not exists public.synagogue_shabbat_agenda_items (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  sort_order integer not null default 0,
  -- שעה אופציונלית בפורמט HH:MM; null = שורה ללא שעה
  item_time text,
  content text not null default '',
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint synagogue_shabbat_agenda_items_time_format
    check (item_time is null or item_time ~ '^\d{2}:\d{2}$')
);

create index if not exists idx_synagogue_shabbat_agenda_items_synagogue
  on public.synagogue_shabbat_agenda_items (synagogue_id, sort_order);

drop trigger if exists trg_synagogue_shabbat_agenda_items_updated_at on public.synagogue_shabbat_agenda_items;
create trigger trg_synagogue_shabbat_agenda_items_updated_at
before update on public.synagogue_shabbat_agenda_items
for each row execute function public.set_updated_at();

-- ===== 44/64 · shabbat-agenda-minyan-migration.sql =====

-- העברת לוח זמנים לשבת מבית הכנסת → למניין
-- כולל העתקת נתונים שכבר הוזנו ב־synagogue_shabbat_agenda_items לכל המניינים של אותו בית כנסת.

create table if not exists public.minyan_shabbat_agenda_items (
  id uuid primary key default gen_random_uuid(),
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  sort_order integer not null default 0,
  item_time text,
  content text not null default '',
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint minyan_shabbat_agenda_items_time_format
    check (item_time is null or item_time ~ '^\d{2}:\d{2}$')
);

create index if not exists idx_minyan_shabbat_agenda_items_minyan
  on public.minyan_shabbat_agenda_items (minyan_id, sort_order);

drop trigger if exists trg_minyan_shabbat_agenda_items_updated_at on public.minyan_shabbat_agenda_items;
create trigger trg_minyan_shabbat_agenda_items_updated_at
before update on public.minyan_shabbat_agenda_items
for each row execute function public.set_updated_at();

-- העתקה: כל שורה ברמת בית הכנסת → עותק לכל מניין של אותו בית כנסת
-- (רק אם טבלת המקור קיימת; לא דורסים מניינים שכבר יש להם לוח)
do $$
begin
  if to_regclass('public.synagogue_shabbat_agenda_items') is null then
    raise notice 'synagogue_shabbat_agenda_items לא קיימת — דילוג על העתקה';
    return;
  end if;

  insert into public.minyan_shabbat_agenda_items (
    minyan_id,
    sort_order,
    item_time,
    content,
    published
  )
  select
    m.id,
    a.sort_order,
    a.item_time,
    a.content,
    a.published
  from public.synagogue_shabbat_agenda_items a
  inner join public.minyanim m on m.synagogue_id = a.synagogue_id
  where not exists (
    select 1
    from public.minyan_shabbat_agenda_items existing
    where existing.minyan_id = m.id
  );

  raise notice 'הועתקו שורות לוח שבת מבית הכנסת למניינים (רק למניינים ללא לוח קיים)';
end $$;

-- לאחר ההעתקה — מסירים את הטבלה הישנה ברמת בית הכנסת
drop table if exists public.synagogue_shabbat_agenda_items;

-- ===== 45/64 · shabbat-agenda-occasion-day-migration.sql =====

-- ימי שבתון בלוח שבת/חג (1–3). ערב היום הראשון אינו יום נפרד.

alter table public.minyan_shabbat_agenda_items
  add column if not exists occasion_day smallint not null default 1;

alter table public.minyan_shabbat_agenda_items
  drop constraint if exists minyan_shabbat_agenda_items_occasion_day_check;

alter table public.minyan_shabbat_agenda_items
  add constraint minyan_shabbat_agenda_items_occasion_day_check
  check (occasion_day in (1, 2, 3));

create index if not exists idx_minyan_shabbat_agenda_items_day
  on public.minyan_shabbat_agenda_items (minyan_id, occasion_day, sort_order);

-- ===== 46/64 · synagogue-lessons-migration.sql =====

-- לוח שיעורים + מסגרות (ערבי לימוד) ברמת בית כנסת.
-- מסך «לוח זמנים מלא»: האם לשלב שיעורים ב־10 הקוביות (לכל מניין).

create table if not exists public.synagogue_lesson_series (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  name text not null,
  audience text,
  price text,
  display_as_group boolean not null default false,
  published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_synagogue_lesson_series_synagogue
  on public.synagogue_lesson_series (synagogue_id, sort_order);

drop trigger if exists trg_synagogue_lesson_series_updated_at on public.synagogue_lesson_series;
create trigger trg_synagogue_lesson_series_updated_at
before update on public.synagogue_lesson_series
for each row execute function public.set_updated_at();

comment on table public.synagogue_lesson_series is
  'מסגרת / ערב לימוד: שם, קהל, מחיר חודשי, והאם להציג כפריט אחד';

create table if not exists public.synagogue_lessons (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  series_id uuid references public.synagogue_lesson_series(id) on delete set null,
  -- בדיוק אחד מ־weekday / lesson_date (נבדק באפליקציה)
  weekday smallint check (weekday is null or (weekday >= 0 and weekday <= 6)),
  lesson_date date,
  start_time time not null,
  topic text,
  speaker text,
  audience text,
  price text,
  published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint synagogue_lessons_schedule_xor check (
    (weekday is not null and lesson_date is null)
    or (weekday is null and lesson_date is not null)
  )
);

create index if not exists idx_synagogue_lessons_synagogue
  on public.synagogue_lessons (synagogue_id, sort_order);

create index if not exists idx_synagogue_lessons_series
  on public.synagogue_lessons (series_id)
  where series_id is not null;

create index if not exists idx_synagogue_lessons_date
  on public.synagogue_lessons (synagogue_id, lesson_date)
  where lesson_date is not null;

create index if not exists idx_synagogue_lessons_weekday
  on public.synagogue_lessons (synagogue_id, weekday)
  where weekday is not null;

drop trigger if exists trg_synagogue_lessons_updated_at on public.synagogue_lessons;
create trigger trg_synagogue_lessons_updated_at
before update on public.synagogue_lessons
for each row execute function public.set_updated_at();

comment on table public.synagogue_lessons is
  'שיעור בודד: חוזר לפי יום בשבוע או חד־פעמי לפי תאריך; יכול להיות משויך למסגרת';

alter table public.minyanim
  add column if not exists full_schedule_show_lessons boolean not null default true;

comment on column public.minyanim.full_schedule_show_lessons is
  'מסך «לוח זמנים מלא»: true = לשלב גם שיעורים בקוביות לפי שעה';

-- ===== 47/64 · lessons-show-price-migration.sql =====

-- האם להציג מחיר במסך «שיעורים» (לא בלוח הזמנים / קוביות).

alter table public.synagogues
  add column if not exists lessons_show_price boolean not null default false;

comment on column public.synagogues.lessons_show_price is
  'מסך שיעורים בלבד: true = להציג מחיר על מסגרת/שיעור; לוח זמנים מלא לעולם לא מציג מחיר';

-- ===== 48/64 · congregants-migration.sql =====

-- מתפללים: כרטיס אדם לפי בית כנסת, נפרד ממשתמשי ניהול (admin_users).
-- עליות ותרומות יתייחסו לטבלה הזו בהמשך.

create table if not exists public.congregants (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid references public.minyanim(id) on delete set null,

  first_name text not null,
  middle_name text,
  last_name text not null,
  nickname text,
  father_name text,
  mother_name text,

  tribe text not null default 'yisrael' check (tribe in ('kohen', 'levi', 'yisrael')),

  gregorian_birth_date date not null,
  hebrew_birth_year integer not null check (hebrew_birth_year between 5000 and 6000),
  hebrew_birth_month integer not null check (hebrew_birth_month between 1 and 13),
  hebrew_birth_day integer not null check (hebrew_birth_day between 1 and 30),
  born_after_sunset boolean not null default false,

  phone text,
  email text,

  is_active boolean not null default true,
  receives_aliyah boolean not null default true,
  registration_status text not null default 'approved' check (registration_status in ('pending', 'approved')),
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_congregants_synagogue
  on public.congregants (synagogue_id, last_name, first_name);

create index if not exists idx_congregants_minyan
  on public.congregants (minyan_id)
  where minyan_id is not null;

create unique index if not exists idx_congregants_synagogue_phone
  on public.congregants (synagogue_id, phone)
  where phone is not null and length(trim(phone)) > 0;

create unique index if not exists idx_congregants_synagogue_email
  on public.congregants (synagogue_id, lower(email))
  where email is not null and length(trim(email)) > 0;

create index if not exists idx_congregants_pending
  on public.congregants (synagogue_id, created_at desc)
  where registration_status = 'pending';

drop trigger if exists trg_congregants_updated_at on public.congregants;
create trigger trg_congregants_updated_at
before update on public.congregants
for each row execute function public.set_updated_at();

alter table public.congregants enable row level security;

comment on table public.congregants is
  'מתפללים רשומים בבית כנסת. לא משתמשי ניהול.';

comment on column public.congregants.tribe is
  'כהן / לוי / ישראל';

comment on column public.congregants.hebrew_birth_month is
  'חודש עברי לפי Hebcal: 1 ניסן … 12 אדר א, 13 אדר ב';

comment on column public.congregants.born_after_sunset is
  'אם נולד אחרי השקיעה, התאריך העברי הוא היום שאחרי התאריך הלועזי';

-- ===== 49/64 · congregants-family-yahrzeit-migration.sql =====

-- מגדר, יארצייט הורים, וקישור בני משפחה בין מתפללים.

alter table public.congregants
  add column if not exists gender text;

update public.congregants
set gender = 'male'
where gender is null or btrim(gender) = '';

alter table public.congregants
  alter column gender set default 'male';

alter table public.congregants
  alter column gender set not null;

alter table public.congregants
  drop constraint if exists congregants_gender_check;

alter table public.congregants
  add constraint congregants_gender_check
  check (gender in ('male', 'female'));

alter table public.congregants
  add column if not exists father_died_gregorian_date date,
  add column if not exists father_died_hebrew_year integer,
  add column if not exists father_died_hebrew_month integer,
  add column if not exists father_died_hebrew_day integer,
  add column if not exists father_died_after_sunset boolean not null default false,
  add column if not exists mother_died_gregorian_date date,
  add column if not exists mother_died_hebrew_year integer,
  add column if not exists mother_died_hebrew_month integer,
  add column if not exists mother_died_hebrew_day integer,
  add column if not exists mother_died_after_sunset boolean not null default false;

alter table public.congregants
  drop constraint if exists congregants_father_death_year_check;
alter table public.congregants
  add constraint congregants_father_death_year_check
  check (father_died_hebrew_year is null or father_died_hebrew_year between 5000 and 6000);

alter table public.congregants
  drop constraint if exists congregants_mother_death_year_check;
alter table public.congregants
  add constraint congregants_mother_death_year_check
  check (mother_died_hebrew_year is null or mother_died_hebrew_year between 5000 and 6000);

create table if not exists public.congregant_relations (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  congregant_id uuid not null references public.congregants(id) on delete cascade,
  related_id uuid not null references public.congregants(id) on delete cascade,
  relation text not null check (relation in ('son', 'daughter', 'husband', 'wife')),
  created_at timestamptz not null default now(),
  unique (congregant_id, related_id),
  check (congregant_id <> related_id)
);

create index if not exists idx_congregant_relations_congregant
  on public.congregant_relations (synagogue_id, congregant_id);

create index if not exists idx_congregant_relations_related
  on public.congregant_relations (synagogue_id, related_id);

alter table public.congregant_relations enable row level security;

comment on column public.congregants.gender is
  'גבר / אשה — לשם תפילה ולקישור משפחה';

comment on column public.congregants.father_died_gregorian_date is
  'פטירת האב — יארצייט וקדימות בעלייה';

comment on column public.congregants.mother_died_gregorian_date is
  'פטירת האם — יארצייט וקדימות בעלייה';

comment on table public.congregant_relations is
  'related הוא בן/בת/בעל/אשה של congregant';

-- ===== 50/64 · congregant-yahrzeits-migration.sql =====

-- יארצייטים: שבעה קרובים + סבא וסבתא. מעתיק גם פטירת אב/אם הקיימת.

create table if not exists public.congregant_yahrzeits (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  congregant_id uuid not null references public.congregants(id) on delete cascade,
  relation text not null check (
    relation in (
      'father',
      'mother',
      'son',
      'daughter',
      'brother',
      'sister',
      'spouse',
      'grandfather',
      'grandmother'
    )
  ),
  person_name text not null default '',
  gregorian_date date,
  hebrew_year integer,
  hebrew_month integer,
  hebrew_day integer,
  after_sunset boolean not null default false,
  created_at timestamptz not null default now(),
  check (hebrew_year is null or hebrew_year between 5000 and 6000)
);

create index if not exists idx_congregant_yahrzeits_congregant
  on public.congregant_yahrzeits (synagogue_id, congregant_id);

alter table public.congregant_yahrzeits enable row level security;

insert into public.congregant_yahrzeits (
  synagogue_id,
  congregant_id,
  relation,
  person_name,
  gregorian_date,
  hebrew_year,
  hebrew_month,
  hebrew_day,
  after_sunset
)
select
  synagogue_id,
  id,
  'father',
  coalesce(father_name, ''),
  father_died_gregorian_date,
  father_died_hebrew_year,
  father_died_hebrew_month,
  father_died_hebrew_day,
  coalesce(father_died_after_sunset, false)
from public.congregants
where
  (father_died_gregorian_date is not null or father_died_hebrew_year is not null)
  and not exists (
    select 1
    from public.congregant_yahrzeits y
    where y.congregant_id = congregants.id
      and y.relation = 'father'
  );

insert into public.congregant_yahrzeits (
  synagogue_id,
  congregant_id,
  relation,
  person_name,
  gregorian_date,
  hebrew_year,
  hebrew_month,
  hebrew_day,
  after_sunset
)
select
  synagogue_id,
  id,
  'mother',
  coalesce(mother_name, ''),
  mother_died_gregorian_date,
  mother_died_hebrew_year,
  mother_died_hebrew_month,
  mother_died_hebrew_day,
  coalesce(mother_died_after_sunset, false)
from public.congregants
where
  (mother_died_gregorian_date is not null or mother_died_hebrew_year is not null)
  and not exists (
    select 1
    from public.congregant_yahrzeits y
    where y.congregant_id = congregants.id
      and y.relation = 'mother'
  );

comment on table public.congregant_yahrzeits is
  'יארצייט של קרוב — שבעה קרובים או סבא/סבתא';

-- ===== 51/64 · congregants-guest-migration.sql =====

-- אורחים לעלייה: כרטיס דל (שם + משפחה, טלפון לא חובה) בלי תאריך לידה.

alter table public.congregants
  add column if not exists is_guest boolean not null default false;

alter table public.congregants
  alter column gregorian_birth_date drop not null;

alter table public.congregants
  alter column hebrew_birth_year drop not null;

alter table public.congregants
  alter column hebrew_birth_month drop not null;

alter table public.congregants
  alter column hebrew_birth_day drop not null;

comment on column public.congregants.is_guest is
  'אורח לעלייה — פרטים דלים, לא נכנס לסבב ההמלצות האוטומטי';

-- ===== 52/64 · congregants-registration-status-migration.sql =====

-- סטטוס הרשמה עצמית: pending עד שהגבאי מאשר. גבאי/אקסל נשארים approved.

alter table public.congregants
  add column if not exists registration_status text;

update public.congregants
set registration_status = 'approved'
where registration_status is null;

alter table public.congregants
  alter column registration_status set default 'approved';

alter table public.congregants
  alter column registration_status set not null;

alter table public.congregants
  drop constraint if exists congregants_registration_status_check;

alter table public.congregants
  add constraint congregants_registration_status_check
  check (registration_status in ('pending', 'approved'));

create index if not exists idx_congregants_pending
  on public.congregants (synagogue_id, created_at desc)
  where registration_status = 'pending';

comment on column public.congregants.registration_status is
  'pending = נרשם לבד ומחכה לאישור הגבאי. approved = רשום.';

-- ===== 53/64 · aliyot-migration.sql =====

-- עליות לתורה: רישום מי עלה בשבת ובחגים (שחרית), לפי מניין.
-- לא כולל קריאת חול. מנחה תתווסף בנפרד אם יידרש.

create table if not exists public.aliyah_sessions (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  service_date date not null,
  service_key text not null default 'shacharit' check (service_key in ('shacharit')),
  parasha_label text,
  hebrew_date_label text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (minyan_id, service_date, service_key)
);

create index if not exists idx_aliyah_sessions_synagogue_date
  on public.aliyah_sessions (synagogue_id, service_date desc);

create table if not exists public.aliyah_assignments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.aliyah_sessions(id) on delete cascade,
  slot_key text not null,
  sort_order integer not null default 0,
  congregant_id uuid references public.congregants(id) on delete set null,
  no_kohen_resolution text check (
    no_kohen_resolution is null or no_kohen_resolution in ('yisrael', 'skip')
  ),
  notes text,
  unique (session_id, slot_key)
);

create index if not exists idx_aliyah_assignments_session
  on public.aliyah_assignments (session_id, sort_order);

create index if not exists idx_aliyah_assignments_congregant
  on public.aliyah_assignments (congregant_id)
  where congregant_id is not null;

drop trigger if exists trg_aliyah_sessions_updated_at on public.aliyah_sessions;
create trigger trg_aliyah_sessions_updated_at
before update on public.aliyah_sessions
for each row execute function public.set_updated_at();

alter table public.aliyah_sessions enable row level security;
alter table public.aliyah_assignments enable row level security;

comment on table public.aliyah_sessions is
  'גיליון עליות ליום קריאה (שבת/חג) במניין';

comment on table public.aliyah_assignments is
  'מי עלה בכל עלייה בגיליון';

-- ===== 54/64 · aliyah-plan-migration.sql =====

-- תכנון עליות לשבת/חג הקרובים: הגדרות מנהג למניין, חיובים ידניים, ותכנון שמור.
-- הרישום של מי עלה בפועל נשאר ב־aliyah_sessions / aliyah_assignments.

create table if not exists public.minyan_aliyah_settings (
  minyan_id uuid primary key references public.minyanim(id) on delete cascade,
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  yahrzeit_timing text not null default 'shabbat_before'
    check (yahrzeit_timing in ('shabbat_before', 'shabbat_of_week')),
  yahrzeit_scope text not null default 'all'
    check (yahrzeit_scope in ('parents', 'all')),
  maftir_for_yahrzeit boolean not null default true,
  maftir_for_bar_mitzvah boolean not null default true,
  separate_relatives boolean not null default true,
  extra_aliyot_for_chiyuvim boolean not null default true,
  backups_count integer not null default 2 check (backups_count between 0 and 3),
  min_weeks_between integer not null default 3 check (min_weeks_between between 0 and 26),
  priority_order text[] not null default array[
    'chatan', 'bar_mitzvah', 'father_of_baby', 'yahrzeit_parent',
    'bar_mitzvah_father', 'yahrzeit_other', 'guest', 'other'
  ],
  email_enabled boolean not null default true,
  email_recipients text,
  updated_at timestamptz not null default now()
);

create table if not exists public.aliyah_chiyuv_events (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  congregant_id uuid not null references public.congregants(id) on delete cascade,
  service_date date not null,
  kind text not null check (kind in ('chatan', 'bar_mitzvah', 'father_of_baby', 'guest', 'other')),
  preferred_slot text,
  notes text,
  created_at timestamptz not null default now(),
  unique (minyan_id, service_date, congregant_id)
);

create index if not exists idx_aliyah_chiyuv_events_date
  on public.aliyah_chiyuv_events (minyan_id, service_date);

create table if not exists public.aliyah_plans (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  service_date date not null,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (minyan_id, service_date)
);

create table if not exists public.aliyah_plan_slots (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.aliyah_plans(id) on delete cascade,
  slot_key text not null,
  sort_order integer not null default 0,
  rank smallint not null default 0 check (rank between 0 and 3),
  congregant_id uuid references public.congregants(id) on delete set null,
  reason text,
  locked boolean not null default false,
  unique (plan_id, slot_key, rank)
);

create index if not exists idx_aliyah_plan_slots_plan
  on public.aliyah_plan_slots (plan_id, sort_order, rank);

drop trigger if exists trg_aliyah_plans_updated_at on public.aliyah_plans;
create trigger trg_aliyah_plans_updated_at
before update on public.aliyah_plans
for each row execute function public.set_updated_at();

drop trigger if exists trg_minyan_aliyah_settings_updated_at on public.minyan_aliyah_settings;
create trigger trg_minyan_aliyah_settings_updated_at
before update on public.minyan_aliyah_settings
for each row execute function public.set_updated_at();

alter table public.minyan_aliyah_settings enable row level security;
alter table public.aliyah_chiyuv_events enable row level security;
alter table public.aliyah_plans enable row level security;
alter table public.aliyah_plan_slots enable row level security;

comment on table public.minyan_aliyah_settings is 'מנהגי המניין לחישוב המלצות עליות';
comment on table public.aliyah_chiyuv_events is 'חיובים שהגבאי מזין ידנית: חתן, אבי הבן, אורח וכו׳';
comment on table public.aliyah_plans is 'תכנון עליות שמור ליום קריאה';
comment on table public.aliyah_plan_slots is 'בכל עלייה: rank 0 = מומלץ, 1-3 = מחליפים';

-- ===== 55/64 · aliyah-messages-migration.sql =====

-- הודעות לעולים: אישור קבלת הודעות במתפלל, קישור תרומה ונוסח הודעה בבית הכנסת,
-- ויומן של הודעות וואטסאפ שהגבאי פתח מתוך גיליון העליות.

alter table public.congregants
  add column if not exists messages_consent boolean not null default false,
  add column if not exists messages_consent_at timestamptz,
  add column if not exists messages_consent_source text,
  add column if not exists messages_token uuid not null default gen_random_uuid();

alter table public.congregants
  drop constraint if exists congregants_messages_consent_source_check;

alter table public.congregants
  add constraint congregants_messages_consent_source_check
  check (messages_consent_source is null or messages_consent_source in ('self_join', 'gabbai', 'link'));

create unique index if not exists idx_congregants_messages_token
  on public.congregants (messages_token);

comment on column public.congregants.messages_consent is
  'האם המתפלל אישר לקבל הודעות (וואטסאפ / SMS) מבית הכנסת';
comment on column public.congregants.messages_consent_at is
  'מתי האישור ניתן או בוטל לאחרונה';
comment on column public.congregants.messages_consent_source is
  'מי שינה לאחרונה: self_join = טופס ההרשמה, gabbai = הגבאי, link = הקישור האישי';
comment on column public.congregants.messages_token is
  'מזהה אקראי לקישור האישי לאישור / ביטול הודעות';

alter table public.synagogues
  add column if not exists donation_url text,
  add column if not exists aliyah_message_template text;

comment on column public.synagogues.donation_url is
  'קישור קבוע לתרומה (JGive או אחר) שנכנס להודעה לעולים';
comment on column public.synagogues.aliyah_message_template is
  'נוסח ההודעה לעולים. ריק = נוסח ברירת המחדל';

create table if not exists public.aliyah_message_log (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid references public.minyanim(id) on delete set null,
  service_date date not null,
  congregant_id uuid references public.congregants(id) on delete set null,
  channel text not null default 'whatsapp_manual' check (channel in ('whatsapp_manual')),
  opened_by uuid,
  opened_at timestamptz not null default now()
);

create index if not exists idx_aliyah_message_log_synagogue
  on public.aliyah_message_log (synagogue_id, opened_at desc);

create index if not exists idx_aliyah_message_log_sheet
  on public.aliyah_message_log (minyan_id, service_date);

alter table public.aliyah_message_log enable row level security;

comment on table public.aliyah_message_log is
  'כל לחיצה של הגבאי על «שליחה בוואטסאפ» לעולה. הבסיס לספירת הודעות בדוח החודשי.';

-- ===== 56/64 · service-duties-migration.sql =====

-- תורנויות שבת: העדפות מתפלל, שיבוץ/רישום בפועל, הגדרות קיר, הודעות, ומסך serviceDuties.

-- העדפות מתפלל
create table if not exists public.congregant_service_prefs (
  congregant_id uuid primary key references public.congregants(id) on delete cascade,
  willing_chazan boolean not null default false,
  willing_baal_koreh boolean not null default false,
  willing_anim_zemirot boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.congregant_service_prefs enable row level security;

-- הגדרות לפי מניין (מה להציג במסך התורנויות)
create table if not exists public.minyan_service_duty_settings (
  minyan_id uuid primary key references public.minyanim(id) on delete cascade,
  show_chazan_kabbalat boolean not null default true,
  show_chazan_shacharit boolean not null default true,
  show_chazan_musaf boolean not null default true,
  show_baal_koreh boolean not null default true,
  show_anim_zemirot boolean not null default true,
  wall_name_style text not null default 'prayer'
    check (wall_name_style in ('prayer', 'full', 'first')),
  updated_at timestamptz not null default now()
);

alter table public.minyan_service_duty_settings enable row level security;

-- תבנית וואטסאפ לתורנים
alter table public.synagogues
  add column if not exists service_duty_message_template text;

-- תכנון לשבת
create table if not exists public.service_duty_plans (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  service_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (minyan_id, service_date)
);

create index if not exists idx_service_duty_plans_synagogue_date
  on public.service_duty_plans (synagogue_id, service_date);

create table if not exists public.service_duty_plan_slots (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.service_duty_plans(id) on delete cascade,
  role_key text not null
    check (role_key in (
      'chazan_kabbalat',
      'chazan_shacharit',
      'chazan_musaf',
      'baal_koreh',
      'anim_zemirot'
    )),
  congregant_id uuid references public.congregants(id) on delete set null,
  guest_name text not null default '',
  locked boolean not null default false,
  notes text not null default '',
  unique (plan_id, role_key)
);

create index if not exists idx_service_duty_plan_slots_congregant
  on public.service_duty_plan_slots (congregant_id)
  where congregant_id is not null;

-- רישום בפועל
create table if not exists public.service_duty_actuals (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid not null references public.minyanim(id) on delete cascade,
  service_date date not null,
  role_key text not null
    check (role_key in (
      'chazan_kabbalat',
      'chazan_shacharit',
      'chazan_musaf',
      'baal_koreh',
      'anim_zemirot'
    )),
  congregant_id uuid references public.congregants(id) on delete set null,
  guest_name text not null default '',
  parasha_label text not null default '',
  hebrew_date_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (minyan_id, service_date, role_key)
);

create index if not exists idx_service_duty_actuals_role_date
  on public.service_duty_actuals (minyan_id, role_key, service_date desc);

create index if not exists idx_service_duty_actuals_congregant
  on public.service_duty_actuals (congregant_id, role_key, service_date desc)
  where congregant_id is not null;

-- לוג לחיצות וואטסאפ
create table if not exists public.service_duty_message_log (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid references public.minyanim(id) on delete set null,
  service_date date not null,
  role_key text not null,
  congregant_id uuid references public.congregants(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.service_duty_plans enable row level security;
alter table public.service_duty_plan_slots enable row level security;
alter table public.service_duty_actuals enable row level security;
alter table public.service_duty_message_log enable row level security;

drop trigger if exists trg_congregant_service_prefs_updated_at on public.congregant_service_prefs;
create trigger trg_congregant_service_prefs_updated_at
before update on public.congregant_service_prefs
for each row execute function public.set_updated_at();

drop trigger if exists trg_minyan_service_duty_settings_updated_at on public.minyan_service_duty_settings;
create trigger trg_minyan_service_duty_settings_updated_at
before update on public.minyan_service_duty_settings
for each row execute function public.set_updated_at();

drop trigger if exists trg_service_duty_plans_updated_at on public.service_duty_plans;
create trigger trg_service_duty_plans_updated_at
before update on public.service_duty_plans
for each row execute function public.set_updated_at();

drop trigger if exists trg_service_duty_actuals_updated_at on public.service_duty_actuals;
create trigger trg_service_duty_actuals_updated_at
before update on public.service_duty_actuals
for each row execute function public.set_updated_at();

-- מסך serviceDuties ברוטטור הקיר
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
    'serviceDuties'
  ));

comment on table public.congregant_service_prefs is
  'העדפות מתפלל לתורנויות: חזן / בעל קורא / אנעים זמירות';
comment on table public.service_duty_plans is
  'תכנון תורנויות לשבת לפי מניין ותאריך';
comment on table public.service_duty_actuals is
  'רישום בפועל של תורנויות — בסיס לתור הוגן';

-- ===== 57/64 · gabbai-query-indexes-migration.sql =====

-- אינדקסים לשאילתות נפוצות בממשק הגבאי (עליות / תורנויות).
-- בטוח להרצה חוזרת.

-- היסטוריית עליות לפי מניין ותאריך (גיליון / תורים)
create index if not exists idx_aliyah_sessions_minyan_date
  on public.aliyah_sessions (minyan_id, service_date desc);

-- תכנון עליות לפי מניין ותאריך
create index if not exists idx_aliyah_plans_minyan_date
  on public.aliyah_plans (minyan_id, service_date desc);

-- רישומי תורנות לפי מניין ותאריך (סיכום שבתות / דוח)
create index if not exists idx_service_duty_actuals_minyan_date
  on public.service_duty_actuals (minyan_id, service_date desc);

-- לוג הודעות תורנות
create index if not exists idx_service_duty_message_log_minyan_date
  on public.service_duty_message_log (minyan_id, service_date desc);

-- ===== 58/64 · hub-minyan-migration.sql =====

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

-- ===== 59/64 · family-parents-migration.sql =====

-- אב/אם בקישורי משפחה + קישור דו־כיווני (בן↔אב, בת↔אם וכו׳).

alter table public.congregant_relations
  drop constraint if exists congregant_relations_relation_check;

alter table public.congregant_relations
  add constraint congregant_relations_relation_check
  check (relation in ('son', 'daughter', 'husband', 'wife', 'father', 'mother'));

comment on column public.congregant_relations.relation is
  'קרבה מנקודת מבט של congregant_id כלפי related_id: בן/בת/בעל/אשה/אב/אם';

-- ===== 60/64 · push-notifications-migration.sql =====

-- התראות Push: מנויים, הודעות (מיידי / מתוזמן), וסינון לפי מניין.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid references public.minyanim(id) on delete set null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_unique unique (endpoint)
);

create index if not exists idx_push_subscriptions_synagogue
  on public.push_subscriptions (synagogue_id);

create index if not exists idx_push_subscriptions_synagogue_minyan
  on public.push_subscriptions (synagogue_id, minyan_id);

create table if not exists public.push_messages (
  id uuid primary key default gen_random_uuid(),
  synagogue_id text not null references public.synagogues(id) on delete cascade,
  minyan_id uuid references public.minyanim(id) on delete set null,
  title text not null,
  body text not null,
  template_key text,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'sending', 'sent', 'cancelled', 'failed')),
  scheduled_for timestamptz,
  sent_at timestamptz,
  created_by text,
  success_count integer not null default 0,
  fail_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_messages_synagogue_created
  on public.push_messages (synagogue_id, created_at desc);

create index if not exists idx_push_messages_due
  on public.push_messages (scheduled_for)
  where status = 'scheduled';

alter table public.push_subscriptions enable row level security;
alter table public.push_messages enable row level security;

comment on table public.push_subscriptions is
  'מנויי Web Push לאפליקציית המתפללים, לפי בית כנסת (ומניין אופציונלי)';

comment on table public.push_messages is
  'הודעות שהגבאי שלח או תזמן; לחיצה על ההתראה פותחת דף ייעודי עם התוכן';

-- ===== 61/64 · system-announcements-migration.sql =====

-- הודעות עדכון מערכת לגבאים + מנויי Web Push של מנהלים (לא מתפללים).

create table if not exists public.admin_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint admin_push_subscriptions_endpoint_unique unique (endpoint)
);

create index if not exists idx_admin_push_subscriptions_user
  on public.admin_push_subscriptions (user_id);

create table if not exists public.system_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null default '',
  body text not null default '',
  action_items text not null default '',
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  published_at timestamptz,
  created_by text,
  push_success_count integer not null default 0,
  push_fail_count integer not null default 0,
  source_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_system_announcements_status_published
  on public.system_announcements (status, published_at desc);

alter table public.admin_push_subscriptions enable row level security;
alter table public.system_announcements enable row level security;

comment on table public.admin_push_subscriptions is
  'מנויי Web Push של גבאים/מנהלים (לפי user_id), לקבלת עדכוני מערכת';

comment on table public.system_announcements is
  'הודעות «מה חדש» שמנהל המערכת מפרסם ושולח בדחיפה לגבאים';

-- ===== 62/64 · system-announcements-source-hash-migration.sql =====

-- סימון טיוטת pending שכבר פורסמה (כדי לא לשלוח שוב את אותו תוכן).
alter table public.system_announcements
  add column if not exists source_hash text;

create index if not exists idx_system_announcements_source_hash
  on public.system_announcements (source_hash)
  where source_hash is not null;

-- ===== 63/64 · 2026-12-23-display-styles-migration.sql =====

-- שינויים מיידיים, 23.12.2026: סגנונות התצוגה.
-- להריץ פעם אחת במסד הקיים, מיד אחרי שהקוד החדש עלה לאוויר. הרצה חוזרת לא מזיקה.
--
-- 1. מוסיף את «עתיק יומין» ואת הצבעים שלו (כחול עתיק, אדום עתיק).
-- 2. מסיר את «עץ וכסף» ואת «כחול מלכותי». מניין ששמור עם אחד מהם עובר ל«קלאסי».



alter table public.minyanim
drop constraint if exists minyanim_display_style_check;

update public.minyanim
set display_style = 'classic'
where display_style in ('woodSilver', 'royalBlue');

alter table public.minyanim
add constraint minyanim_display_style_check
check (display_style in ('classic', 'modern', 'minimal', 'veryBold', 'atikYomin'));

alter table public.minyanim
drop constraint if exists minyanim_display_palette_check;

alter table public.minyanim
add constraint minyanim_display_palette_check
check (
  display_palette is null
  or display_palette in ('inkIvory', 'azureGold', 'classicBurgundy', 'antiqueBlue', 'antiqueRed')
);

-- ===== 64/64 · 2026-12-24-rls-migration.sql =====

-- נעילת גישה ישירה לכל הטבלאות, 24.12.2026.
-- להריץ פעם אחת במסד הקיים. הרצה חוזרת לא מזיקה, ולא משנה נתונים.
--
-- האתר ניגש למסד רק מהשרת, עם מפתח השרת. הדפדפן מקבל רק התחברות.
-- לכן אין צורך שהמפתח הציבורי יקרא או יכתוב טבלאות, חוץ מקריאה של
-- זמני תפילה והלכות שפורסמו (כבר מוגדר ב־policies.sql).
-- בלי הנעילה הזו, מי שמחזיק במפתח הציבורי יכול לקרוא ולשנות נתונים ישירות.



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
