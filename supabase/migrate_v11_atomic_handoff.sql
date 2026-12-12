-- Atomic and idempotent transfer of an intake to an assigned specialist.
-- Run once in Supabase SQL Editor before deploying this application version.

alter table public.tickets
  add column if not exists assigned_to uuid references public.admin_users(id) on delete set null;
create index if not exists tickets_assigned_to_status_idx on public.tickets (assigned_to, status);

create or replace function public.submit_intake_to_specialist(
  p_intake_id uuid,
  p_email text,
  p_force boolean,
  p_handoff_summary text
) returns table (
  ticket_id uuid,
  ticket_created_at timestamptz,
  specialist_id uuid,
  specialist_name text,
  already_submitted boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_intake public.ticket_intakes%rowtype;
  v_ticket public.tickets%rowtype;
  v_assignee uuid;
  v_assignee_name text;
begin
  -- The row lock serializes double-clicks and concurrent network retries.
  select i.* into v_intake
  from public.ticket_intakes i
  join public.clients c on c.id = i.client_id
  where i.id = p_intake_id and lower(c.email) = lower(trim(p_email))
  for update of i;

  if not found then raise exception 'INTAKE_NOT_FOUND'; end if;

  select t.* into v_ticket from public.tickets t where t.intake_id = p_intake_id;
  if found then
    select u.display_name into v_assignee_name from public.admin_users u where u.id = v_ticket.assigned_to;
    return query select v_ticket.id, v_ticket.created_at, v_ticket.assigned_to, v_assignee_name, true;
    return;
  end if;

  if v_intake.state = 'expired' or v_intake.expires_at < now() then raise exception 'INTAKE_EXPIRED'; end if;
  if not p_force and (v_intake.state <> 'ready' or v_intake.ai_completeness_score < 80 or jsonb_array_length(v_intake.ai_missing_questions) > 0) then
    raise exception 'INTAKE_NOT_READY';
  end if;

  -- Assign the least-loaded active specialist. Admin is a fallback, owner is last.
  select u.id, u.display_name into v_assignee, v_assignee_name
  from public.admin_users u
  left join public.tickets t on t.assigned_to = u.id and t.status not in ('resolved', 'closed')
  where u.is_active = true
  group by u.id, u.display_name, u.role, u.created_at
  order by case u.role when 'agent' then 0 when 'admin' then 1 else 2 end, count(t.id), u.created_at
  limit 1;

  insert into public.tickets (
    intake_id, client_id, client_website_id, subject, message,
    ai_category, ai_priority, ai_summary, ai_missing_info, ai_suggested_reply,
    ai_structured_request, ai_completeness_score, ai_mode, ai_provider, ai_model,
    handoff_summary, status, assigned_to
  ) values (
    v_intake.id, v_intake.client_id, v_intake.client_website_id, v_intake.subject, v_intake.initial_message,
    v_intake.ai_category, v_intake.ai_priority, v_intake.ai_summary, v_intake.ai_missing_questions,
    coalesce(nullif(v_intake.ai_suggested_reply, ''), 'Спасибо за подробное описание. Заявка передана специалисту на проверку.'),
    v_intake.ai_structured_request, v_intake.ai_completeness_score, v_intake.ai_mode, v_intake.ai_provider, v_intake.ai_model,
    left(p_handoff_summary, 16000), 'new', v_assignee
  ) returning * into v_ticket;

  update public.ticket_intake_messages set ticket_id = v_ticket.id where intake_id = v_intake.id;
  update public.ticket_intakes set state = 'submitted', updated_at = now() where id = v_intake.id;

  return query select v_ticket.id, v_ticket.created_at, v_assignee, v_assignee_name, false;
end;
$$;

revoke all on function public.submit_intake_to_specialist(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.submit_intake_to_specialist(uuid, text, boolean, text) to service_role;
