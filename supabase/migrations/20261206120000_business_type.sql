-- What kind of business a project is. Drives the sidebar (only the tabs that
-- business needs, the rest under "More"), the Home checklist and the starter
-- WhatsApp flow. Null = not picked yet: every tab is shown, as before.
-- Run BEFORE deploying the frontend (it reads and writes this column).
-- Safe to re-run.

alter table projects add column if not exists business_type text;

alter table projects drop constraint if exists projects_business_type_check;
alter table projects add constraint projects_business_type_check check (
  business_type is null or business_type in (
    'restaurant', 'clinic_salon', 'service_repair', 'retail',
    'tuition', 'events_company', 'consultant', 'other'
  )
);
