-- КИТ Support AI — relational schema.
-- Run the whole script in Supabase SQL Editor for a new project.

create extension if not exists pgcrypto;

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.client_websites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now(),
  unique (client_id, url)
);

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete restrict,
  client_website_id uuid references public.client_websites(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  subject text not null,
  message text not null,
  ai_category text not null default 'Другое',
  ai_priority text not null default 'Средний',
  ai_summary text not null default '',
  ai_missing_info jsonb not null default '[]'::jsonb,
  ai_suggested_reply text not null default '',
  ai_structured_request jsonb not null default '{}'::jsonb,
  ai_completeness_score integer not null default 0 check (ai_completeness_score between 0 and 100),
  ai_mode text not null default 'demo',
  ai_provider text,
  ai_model text,
  handoff_summary text not null default '',
  status text not null default 'new'
    check (status in ('new','accepted','in_progress','waiting_client','resolved','closed')),
  admin_reply text,
  replied_at timestamptz
);

create table if not exists public.ticket_intakes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  client_website_id uuid references public.client_websites(id) on delete set null,
  subject text not null,
  initial_message text not null,
  state text not null default 'collecting' check (state in ('collecting','ready','submitted','expired')),
  ai_category text not null default 'Другое',
  ai_priority text not null default 'Средний',
  ai_summary text not null default '',
  ai_missing_questions jsonb not null default '[]'::jsonb,
  ai_structured_request jsonb not null default '{}'::jsonb,
  ai_completeness_score integer not null default 0 check (ai_completeness_score between 0 and 100),
  ai_suggested_reply text not null default '',
  ai_mode text not null default 'demo',
  ai_provider text,
  ai_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

alter table public.tickets
  add column if not exists intake_id uuid references public.ticket_intakes(id) on delete set null;
create unique index if not exists tickets_intake_id_unique on public.tickets(intake_id) where intake_id is not null;

create table if not exists public.ticket_intake_messages (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references public.ticket_intakes(id) on delete cascade,
  ticket_id uuid references public.tickets(id) on delete set null,
  sender text not null check (sender in ('client','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sender text not null check (sender in ('client','admin')),
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text not null,
  password_hash text not null,
  role text not null default 'agent' check (role in ('owner','admin','agent')),
  is_active boolean not null default true,
  created_by uuid references public.admin_users(id) on delete set null,
  last_login_at timestamptz,
  session_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_username_format check (username ~ '^[a-z0-9._-]{3,40}$')
);

alter table public.tickets
  add column if not exists assigned_to uuid references public.admin_users(id) on delete set null;
create index if not exists tickets_assigned_to_status_idx on public.tickets (assigned_to, status);

create index if not exists clients_email_idx on public.clients (email);
create index if not exists client_websites_client_idx on public.client_websites (client_id);
create index if not exists tickets_created_at_idx on public.tickets (created_at desc);
create index if not exists tickets_status_idx on public.tickets (status);
create index if not exists tickets_client_idx on public.tickets (client_id);
create index if not exists ticket_intakes_created_at_idx on public.ticket_intakes (created_at desc);
create index if not exists ticket_intakes_state_idx on public.ticket_intakes (state);
create index if not exists ticket_intake_messages_intake_idx on public.ticket_intake_messages (intake_id, created_at);
create index if not exists ticket_intake_messages_ticket_idx on public.ticket_intake_messages (ticket_id, created_at);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);
create index if not exists admin_users_active_idx on public.admin_users (is_active, role);

-- All data access is server-side through the Supabase service role. No anonymous policies.
alter table public.clients enable row level security;
alter table public.client_websites enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_intakes enable row level security;
alter table public.ticket_intake_messages enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.admin_users enable row level security;

-- AI settings. Provider API keys are encrypted by the server before being stored here.
create table if not exists public.ai_agent_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  provider text not null default 'openrouter',
  base_url text not null default 'https://openrouter.ai/api/v1',
  model text not null default 'baidu/ernie-5.5-flash-preview:free',
  instructions text not null default '',
  api_key_encrypted text,
  api_key_iv text,
  api_key_auth_tag text,
  updated_at timestamptz not null default now()
);
alter table public.ai_agent_settings enable row level security;
insert into public.ai_agent_settings (id, enabled, provider, base_url, model, instructions)
values (1, true, 'openrouter', 'https://openrouter.ai/api/v1', 'baidu/ernie-5.5-flash-preview:free', '')
on conflict (id) do nothing;

-- Atomic per-IP request throttling, shared by public requests and login attempts.
create table if not exists public.request_rate_limits (
  ip_hash text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0
);
alter table public.request_rate_limits enable row level security;

create or replace function public.allow_ticket_request(
  p_ip_hash text, p_limit integer default 5, p_window_seconds integer default 600
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  allowed boolean;
begin
  insert into public.request_rate_limits (ip_hash, window_started_at, request_count)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update set
    window_started_at = case
      when now() - public.request_rate_limits.window_started_at >= make_interval(secs => p_window_seconds) then now()
      else public.request_rate_limits.window_started_at
    end,
    request_count = case
      when now() - public.request_rate_limits.window_started_at >= make_interval(secs => p_window_seconds) then 1
      else public.request_rate_limits.request_count + 1
    end
  returning request_count <= p_limit into allowed;
  return allowed;
end;
$$;
revoke all on function public.allow_ticket_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.allow_ticket_request(text, integer, integer) to service_role;

-- First owner creation is serialized so two people cannot both claim first-run setup.
create or replace function public.create_initial_admin(
  p_username text, p_display_name text, p_password_hash text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_id uuid;
begin
  perform pg_advisory_xact_lock(7720412026);
  if exists (select 1 from public.admin_users) then
    raise exception 'ADMIN_ALREADY_INITIALIZED';
  end if;
  insert into public.admin_users (username, display_name, password_hash, role, is_active)
  values (lower(p_username), p_display_name, p_password_hash, 'owner', true)
  returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.create_initial_admin(text, text, text) from public, anon, authenticated;
grant execute on function public.create_initial_admin(text, text, text) to service_role;

-- Creates and assigns a ticket in one transaction. Repeated calls return the
-- same ticket, so browser retries and double-clicks cannot create duplicates.
create or replace function public.submit_intake_to_specialist(
  p_intake_id uuid, p_email text, p_force boolean, p_handoff_summary text
) returns table (
  ticket_id uuid, ticket_created_at timestamptz, specialist_id uuid,
  specialist_name text, already_submitted boolean
)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_intake public.ticket_intakes%rowtype;
  v_ticket public.tickets%rowtype;
  v_assignee uuid;
  v_assignee_name text;
begin
  select i.* into v_intake from public.ticket_intakes i
  join public.clients c on c.id = i.client_id
  where i.id = p_intake_id and lower(c.email) = lower(trim(p_email)) for update of i;
  if not found then raise exception 'INTAKE_NOT_FOUND'; end if;

  select t.* into v_ticket from public.tickets t where t.intake_id = p_intake_id;
  if found then
    select u.display_name into v_assignee_name from public.admin_users u where u.id = v_ticket.assigned_to;
    return query select v_ticket.id, v_ticket.created_at, v_ticket.assigned_to, v_assignee_name, true;
    return;
  end if;
  if v_intake.state = 'expired' or v_intake.expires_at < now() then raise exception 'INTAKE_EXPIRED'; end if;
  if not p_force and (v_intake.state <> 'ready' or v_intake.ai_completeness_score < 80 or jsonb_array_length(v_intake.ai_missing_questions) > 0) then raise exception 'INTAKE_NOT_READY'; end if;

  select u.id, u.display_name into v_assignee, v_assignee_name from public.admin_users u
  left join public.tickets t on t.assigned_to = u.id and t.status not in ('resolved', 'closed')
  where u.is_active = true group by u.id, u.display_name, u.role, u.created_at
  order by case u.role when 'agent' then 0 when 'admin' then 1 else 2 end, count(t.id), u.created_at limit 1;

  insert into public.tickets (
    intake_id, client_id, client_website_id, subject, message, ai_category, ai_priority,
    ai_summary, ai_missing_info, ai_suggested_reply, ai_structured_request,
    ai_completeness_score, ai_mode, ai_provider, ai_model, handoff_summary, status, assigned_to
  ) values (
    v_intake.id, v_intake.client_id, v_intake.client_website_id, v_intake.subject, v_intake.initial_message,
    v_intake.ai_category, v_intake.ai_priority, v_intake.ai_summary, v_intake.ai_missing_questions,
    coalesce(nullif(v_intake.ai_suggested_reply, ''), 'Спасибо за подробное описание. Заявка передана специалисту на проверку.'),
    v_intake.ai_structured_request, v_intake.ai_completeness_score, v_intake.ai_mode, v_intake.ai_provider,
    v_intake.ai_model, left(p_handoff_summary, 16000), 'new', v_assignee
  ) returning * into v_ticket;
  update public.ticket_intake_messages set ticket_id = v_ticket.id where intake_id = v_intake.id;
  update public.ticket_intakes set state = 'submitted', updated_at = now() where id = v_intake.id;
  return query select v_ticket.id, v_ticket.created_at, v_assignee, v_assignee_name, false;
end;
$$;
revoke all on function public.submit_intake_to_specialist(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.submit_intake_to_specialist(uuid, text, boolean, text) to service_role;

-- V15 (для новых установок): сроки исполнения, время первого ответа и решения.
alter table public.tickets add column if not exists due_at timestamptz;
alter table public.tickets add column if not exists first_response_at timestamptz;
alter table public.tickets add column if not exists resolved_at timestamptz;
create index if not exists tickets_due_at_idx on public.tickets (due_at);
