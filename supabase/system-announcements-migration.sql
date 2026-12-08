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
