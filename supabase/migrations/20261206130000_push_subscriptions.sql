-- Phone alerts (Web Push): one row per browser / installed app that turned
-- alerts on. Written by /api/push/subscribe (service role), read by the
-- backend's push.py. RLS: a user can see and remove only their own rows.
-- Run BEFORE deploying the backend and frontend. Safe to re-run.

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_project_idx on push_subscriptions (project_id);

alter table push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_own" on push_subscriptions;
create policy "push_subscriptions_own" on push_subscriptions for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and is_project_owner_or_active_member(auth.uid(), project_id));
