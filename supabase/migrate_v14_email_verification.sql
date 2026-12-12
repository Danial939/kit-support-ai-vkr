-- v14: подтверждение почты кодом перед созданием обращения.
-- Безопасно запускать повторно.
create table if not exists public.email_verifications (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists email_verifications_email_idx
  on public.email_verifications (email, created_at desc);

alter table public.email_verifications enable row level security;
