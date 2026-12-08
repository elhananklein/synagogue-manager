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
