-- Hone Cloud Sync Schema (Supabase Postgres + Row Level Security)
-- Paste into Supabase Dashboard -> SQL Editor -> Run

create table if not exists public.hone_records (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.hone_reports (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.hone_expressions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create index if not exists idx_hone_records_user_updated
  on public.hone_records (user_id, updated_at desc);

create index if not exists idx_hone_reports_user_updated
  on public.hone_reports (user_id, updated_at desc);

create index if not exists idx_hone_expressions_user_updated
  on public.hone_expressions (user_id, updated_at desc);

alter table public.hone_records enable row level security;
alter table public.hone_reports enable row level security;
alter table public.hone_expressions enable row level security;

drop policy if exists "hone_records_own_all" on public.hone_records;
create policy "hone_records_own_all"
  on public.hone_records
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "hone_reports_own_all" on public.hone_reports;
create policy "hone_reports_own_all"
  on public.hone_reports
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "hone_expressions_own_all" on public.hone_expressions;
create policy "hone_expressions_own_all"
  on public.hone_expressions
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
