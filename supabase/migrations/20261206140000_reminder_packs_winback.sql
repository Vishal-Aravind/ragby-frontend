-- Reminders: switch pack while renewing, "Not now" + follow-up, monthly
-- "who has to pay" alert for the owner.
--
-- service_plans.switch_plan_ids: other plans offered when the customer taps
--   Renew (e.g. Monthly -> 6 months). The current plan is always offered.
-- service_plans.winback_days: one follow-up this many days after the plan
--   ends, for customers who tapped "Not now" or never answered (null = none).
--   "Stop" never gets one.
-- service_plans.sorry_message: optional reply to "Not now".
-- customer_plans.renewal_plan_id: the pack the open payment link is for.
-- customer_plans.declined_at / winback_due / winback_sent_at: "Not now" state.
-- projects.reminder_digest_month: 'YYYY-MM' of the last monthly owner alert,
--   claimed with a conditional update so it fires once per month.
--
-- Run BEFORE deploying the backend. Safe to re-run.

alter table service_plans add column if not exists switch_plan_ids uuid[] not null default '{}';
alter table service_plans add column if not exists winback_days integer
  check (winback_days is null or winback_days between 1 and 730);
alter table service_plans add column if not exists sorry_message text;
-- Buttons the merchant switches on. Existing plans keep Stop (their approved
-- templates have it); new plans start without it.
alter table service_plans add column if not exists show_not_now boolean not null default false;
alter table service_plans add column if not exists show_stop boolean not null default true;
alter table service_plans alter column show_stop set default false;

alter table customer_plans add column if not exists renewal_plan_id uuid references service_plans(id) on delete set null;
alter table customer_plans add column if not exists declined_at timestamptz;
alter table customer_plans add column if not exists winback_due date;
alter table customer_plans add column if not exists winback_sent_at timestamptz;
create index if not exists customer_plans_winback_idx on customer_plans (winback_due)
  where winback_due is not null and winback_sent_at is null;

alter table projects add column if not exists reminder_digest_month text;
