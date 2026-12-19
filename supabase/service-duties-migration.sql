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
