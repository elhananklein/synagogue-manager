-- כיתוב קצר אופציונלי להנצחה (עד ~20 תווים באפליקציה)
alter table public.synagogue_memorials
  add column if not exists epithet text not null default '';
