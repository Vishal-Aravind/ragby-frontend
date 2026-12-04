-- ============================================================
-- Service & AMC reminders (Reminders tab)
-- ============================================================
-- service_plans: what a merchant sells ("RO service every 90 days",
--   "AMC 1 year for 2,500"). Offsets are days before the due/end date;
--   a negative offset is an overdue nudge after it.
-- customer_plans: one customer on one plan (one row per machine/site).
--   service_stage / renewal_stage count how many offsets have been handled
--   in the current cycle, same idea as appointments.reminder_stage.
-- customer_plan_events: history shown on the row and used for the summary.
--
-- The backend uses the service role; RLS here only guards direct client
-- access, matching every other project table.
-- Run BEFORE deploying the backend (its hourly job reads these tables).
-- Safe to re-run.
-- ============================================================

create table if not exists service_plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  name text not null,
  service_interval_days integer check (service_interval_days is null or service_interval_days between 1 and 3650),
  contract_days integer check (contract_days is null or contract_days between 1 and 3650),
  renewal_price numeric(12,2) check (renewal_price is null or renewal_price >= 0),
  appointment_service_id uuid references appointment_services(id) on delete set null,
  service_offsets integer[] not null default '{7,1,-3}',
  renewal_offsets integer[] not null default '{30,7,1,-3}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists service_plans_project_idx on service_plans (project_id);

create table if not exists customer_plans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  plan_id uuid not null references service_plans(id) on delete cascade,
  customer_name text not null default '',
  customer_phone text not null,
  item_note text,
  start_date date not null default current_date,
  last_service_date date,
  next_service_date date,
  contract_end_date date,
  service_stage integer not null default 0,
  renewal_stage integer not null default 0,
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  opted_out boolean not null default false,
  renewal_payment_id text,
  renewal_payment_status text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customer_plans_project_idx on customer_plans (project_id);
create index if not exists customer_plans_next_service_idx on customer_plans (next_service_date) where status = 'active';
create index if not exists customer_plans_contract_end_idx on customer_plans (contract_end_date) where status <> 'cancelled';
create index if not exists customer_plans_payment_idx on customer_plans (renewal_payment_id);
create index if not exists customer_plans_phone_idx on customer_plans (project_id, customer_phone);

create table if not exists customer_plan_events (
  id uuid primary key default gen_random_uuid(),
  customer_plan_id uuid not null references customer_plans(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists customer_plan_events_plan_idx on customer_plan_events (customer_plan_id, created_at desc);
create index if not exists customer_plan_events_project_idx on customer_plan_events (project_id, kind, created_at desc);

alter table service_plans enable row level security;
alter table customer_plans enable row level security;
alter table customer_plan_events enable row level security;

drop policy if exists "service_plans_project_access" on service_plans;
create policy "service_plans_project_access" on service_plans for all
  using (is_project_owner_or_active_member(auth.uid(), service_plans.project_id))
  with check (is_project_owner_or_active_member(auth.uid(), service_plans.project_id));

drop policy if exists "customer_plans_project_access" on customer_plans;
create policy "customer_plans_project_access" on customer_plans for all
  using (is_project_owner_or_active_member(auth.uid(), customer_plans.project_id))
  with check (is_project_owner_or_active_member(auth.uid(), customer_plans.project_id));

drop policy if exists "customer_plan_events_project_access" on customer_plan_events;
create policy "customer_plan_events_project_access" on customer_plan_events for all
  using (is_project_owner_or_active_member(auth.uid(), customer_plan_events.project_id))
  with check (is_project_owner_or_active_member(auth.uid(), customer_plan_events.project_id));
