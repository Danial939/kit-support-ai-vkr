-- Migration for installations that used the earlier flat `tickets` table.
-- Back up the database first. Run once in Supabase SQL Editor.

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

alter table public.tickets add column if not exists client_id uuid references public.clients(id);
alter table public.tickets add column if not exists client_website_id uuid references public.client_websites(id);
alter table public.tickets add column if not exists ai_provider text;
alter table public.tickets add column if not exists ai_model text;

insert into public.clients (full_name, email)
select distinct on (lower(email)) coalesce(nullif(client_name, ''), 'Клиент'), lower(email)
from public.tickets
where email is not null and length(trim(email)) > 0
on conflict (email) do nothing;

update public.tickets t
set client_id = c.id
from public.clients c
where lower(t.email) = c.email and t.client_id is null;

insert into public.client_websites (client_id, url)
select distinct t.client_id, t.website_url
from public.tickets t
where t.client_id is not null and t.website_url is not null and length(trim(t.website_url)) > 0
on conflict (client_id, url) do nothing;

update public.tickets t
set client_website_id = w.id
from public.client_websites w
where w.client_id = t.client_id and w.url = t.website_url and t.client_website_id is null;

alter table public.tickets alter column client_id set not null;
alter table public.tickets drop column if exists client_name;
alter table public.tickets drop column if exists email;
alter table public.tickets drop column if exists website_url;

create index if not exists tickets_client_idx on public.tickets (client_id);
create index if not exists client_websites_client_idx on public.client_websites (client_id);
alter table public.clients enable row level security;
alter table public.client_websites enable row level security;


-- AI agent preferences (API key remains in server environment variables).
create table if not exists public.ai_agent_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  provider text not null default 'deepseek',
  base_url text not null default 'https://api.deepseek.com',
  model text not null default 'deepseek-flash',
  instructions text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.ai_agent_settings enable row level security;
insert into public.ai_agent_settings (id, enabled, provider, base_url, model, instructions)
values (1, true, 'deepseek', 'https://api.deepseek.com', 'deepseek-flash', '')
on conflict (id) do nothing;


-- Rate limiting support for the public form.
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
