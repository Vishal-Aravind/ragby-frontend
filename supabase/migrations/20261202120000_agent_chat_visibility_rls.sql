-- Agents can read only chats assigned to them or to nobody (unless granted
-- "all_conversations" or "analytics" on the Team tab). Owner/admin: every chat.
-- The app already enforces this in its API routes; this closes the gap where an
-- agent calls Supabase directly with their own login.
-- "analytics" is included because /api/analytics counts chats with the
-- user's own session, so a stricter rule would skew an agent's analytics.
-- Safe to re-run. Run any time after the frontend deploy.

create or replace function can_see_chat(check_user_id uuid, check_project_id uuid, chat_assigned_to uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select
    exists (
      select 1 from projects
      where projects.id = check_project_id and projects.user_id = check_user_id
    )
    or exists (
      select 1 from project_members pm
      where pm.project_id = check_project_id
        and pm.user_id = check_user_id
        and pm.status = 'active'
        and (
          pm.role <> 'agent'
          or chat_assigned_to is null
          or chat_assigned_to = check_user_id
          or coalesce(pm.permissions, '{}') && array['all_conversations', 'analytics']
        )
    );
$$;

drop policy if exists "chats_project_access" on chats;
create policy "chats_project_access"
  on chats for all
  using (can_see_chat(auth.uid(), chats.project_id, chats.assigned_to))
  with check (can_see_chat(auth.uid(), chats.project_id, chats.assigned_to));

drop policy if exists "chat_messages_project_access" on chat_messages;
create policy "chat_messages_project_access"
  on chat_messages for all
  using (exists (
    select 1 from chats
    where chats.id = chat_messages.chat_id
      and can_see_chat(auth.uid(), chats.project_id, chats.assigned_to)
  ))
  with check (exists (
    select 1 from chats
    where chats.id = chat_messages.chat_id
      and can_see_chat(auth.uid(), chats.project_id, chats.assigned_to)
  ));

drop policy if exists "chat_notes_project_access" on chat_notes;
create policy "chat_notes_project_access"
  on chat_notes for all
  using (exists (
    select 1 from chats
    where chats.id = chat_notes.chat_id
      and can_see_chat(auth.uid(), chats.project_id, chats.assigned_to)
  ))
  with check (exists (
    select 1 from chats
    where chats.id = chat_notes.chat_id
      and can_see_chat(auth.uid(), chats.project_id, chats.assigned_to)
  ));

drop policy if exists "chat_assignment_log_project_access" on chat_assignment_log;
create policy "chat_assignment_log_project_access"
  on chat_assignment_log for all
  using (exists (
    select 1 from chats
    where chats.id = chat_assignment_log.chat_id
      and can_see_chat(auth.uid(), chats.project_id, chats.assigned_to)
  ))
  with check (exists (
    select 1 from chats
    where chats.id = chat_assignment_log.chat_id
      and can_see_chat(auth.uid(), chats.project_id, chats.assigned_to)
  ));
