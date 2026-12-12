-- Upgrade an existing KIT Support AI v2 database to v3.
-- Run once in Supabase SQL Editor. Back up the project first.
create extension if not exists pgcrypto;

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
alter table public.admin_users add column if not exists session_version integer not null default 1;
create index if not exists admin_users_active_idx on public.admin_users (is_active, role);
alter table public.admin_users enable row level security;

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
alter table public.ticket_intakes enable row level security;

create table if not exists public.ticket_intake_messages (
  id uuid primary key default gen_random_uuid(),
  intake_id uuid not null references public.ticket_intakes(id) on delete cascade,
  ticket_id uuid references public.tickets(id) on delete set null,
  sender text not null check (sender in ('client','assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
alter table public.ticket_intake_messages enable row level security;

alter table public.tickets add column if not exists intake_id uuid references public.ticket_intakes(id) on delete set null;
alter table public.tickets add column if not exists ai_structured_request jsonb not null default '{}'::jsonb;
alter table public.tickets add column if not exists ai_completeness_score integer not null default 0;
alter table public.tickets add column if not exists handoff_summary text not null default '';
create unique index if not exists tickets_intake_id_unique on public.tickets(intake_id) where intake_id is not null;
create index if not exists ticket_intakes_created_at_idx on public.ticket_intakes (created_at desc);
create index if not exists ticket_intakes_state_idx on public.ticket_intakes (state);
create index if not exists ticket_intake_messages_intake_idx on public.ticket_intake_messages (intake_id, created_at);
create index if not exists ticket_intake_messages_ticket_idx on public.ticket_intake_messages (ticket_id, created_at);

create or replace function public.create_initial_admin(
  p_username text, p_display_name text, p_password_hash text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare new_id uuid;
begin
  perform pg_advisory_xact_lock(7720412026);
  if exists (select 1 from public.admin_users) then raise exception 'ADMIN_ALREADY_INITIALIZED'; end if;
  insert into public.admin_users (username, display_name, password_hash, role, is_active)
  values (lower(p_username), p_display_name, p_password_hash, 'owner', true)
  returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.create_initial_admin(text, text, text) from public, anon, authenticated;
grant execute on function public.create_initial_admin(text, text, text) to service_role;

create or replace function public.allow_ticket_request(
  p_ip_hash text, p_limit integer default 5, p_window_seconds integer default 600
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare allowed boolean;
begin
  insert into public.request_rate_limits (ip_hash, window_started_at, request_count)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update set
    window_started_at = case when now() - public.request_rate_limits.window_started_at >= make_interval(secs => p_window_seconds) then now() else public.request_rate_limits.window_started_at end,
    request_count = case when now() - public.request_rate_limits.window_started_at >= make_interval(secs => p_window_seconds) then 1 else public.request_rate_limits.request_count + 1 end
  returning request_count <= p_limit into allowed;
  return allowed;
end;
$$;
revoke all on function public.allow_ticket_request(text, integer, integer) from public, anon, authenticated;
grant execute on function public.allow_ticket_request(text, integer, integer) to service_role;


-- Allow an owner/admin to set the provider API key in the admin UI.
-- The server encrypts the key with a key derived from SESSION_SECRET before storing it.
alter table public.ai_agent_settings add column if not exists api_key_encrypted text;
alter table public.ai_agent_settings add column if not exists api_key_iv text;
alter table public.ai_agent_settings add column if not exists api_key_auth_tag text;


-- Replace the retired DeepSeek model name in an existing v2 settings row.
update public.ai_agent_settings
set model = 'deepseek-flash', updated_at = now()
where id = 1 and provider = 'deepseek' and model = 'deepseek-chat';
