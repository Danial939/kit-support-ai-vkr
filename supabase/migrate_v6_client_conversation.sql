-- V6: a durable client-visible conversation after a ticket is handed off.
-- Run this once in the Supabase SQL Editor after schema.sql / previous migrations.

create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sender text not null check (sender in ('client', 'admin')),
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists ticket_messages_ticket_idx
  on public.ticket_messages(ticket_id, created_at);

alter table public.ticket_messages enable row level security;
