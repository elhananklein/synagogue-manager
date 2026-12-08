-- סימון טיוטת pending שכבר פורסמה (כדי לא לשלוח שוב את אותו תוכן).
alter table public.system_announcements
  add column if not exists source_hash text;

create index if not exists idx_system_announcements_source_hash
  on public.system_announcements (source_hash)
  where source_hash is not null;
