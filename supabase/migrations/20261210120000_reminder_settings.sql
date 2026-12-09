-- Reminders: the "Not now" / "Stop" buttons and the reply to "Not now" are
-- one setting per business (Reminders tab), no longer per plan - customers
-- who switch plans kept seeing different buttons.
-- service_plans.show_not_now / show_stop / sorry_message are now unused.
-- Run BEFORE deploying the backend. Safe to re-run.

alter table projects add column if not exists reminders_not_now boolean not null default false;
alter table projects add column if not exists reminders_stop boolean not null default false;
alter table projects add column if not exists reminders_sorry_message text;

-- Keep what merchants already chose on any of their plans.
update projects p set reminders_not_now = true
where not p.reminders_not_now
  and exists (select 1 from service_plans s where s.project_id = p.id and s.show_not_now);
update projects p set reminders_sorry_message = s.sorry_message
from (select distinct on (project_id) project_id, sorry_message from service_plans
      where sorry_message is not null order by project_id, created_at) s
where s.project_id = p.id and p.reminders_sorry_message is null;
