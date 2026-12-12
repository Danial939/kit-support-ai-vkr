-- V9: распределение заявок между специалистами, сроки исполнения и данные для аналитики.
-- Выполнить один раз в Supabase SQL Editor. Безопасно запускать повторно.

alter table public.tickets add column if not exists assigned_to uuid references public.admin_users(id) on delete set null;
alter table public.tickets add column if not exists due_at timestamptz;
alter table public.tickets add column if not exists first_response_at timestamptz;
alter table public.tickets add column if not exists resolved_at timestamptz;

create index if not exists tickets_assigned_to_idx on public.tickets (assigned_to);
create index if not exists tickets_due_at_idx on public.tickets (due_at);
create index if not exists tickets_created_at_idx on public.tickets (created_at);

-- Заявкам, созданным до миграции, проставляем срок по приоритету (часы: 4 / 24 / 72 / 120).
update public.tickets set due_at = created_at + case ai_priority
  when 'Критический' then interval '4 hours'
  when 'Высокий' then interval '24 hours'
  when 'Низкий' then interval '120 hours'
  else interval '72 hours' end
where due_at is null;

update public.tickets set first_response_at = replied_at where first_response_at is null and replied_at is not null;
update public.tickets set resolved_at = updated_at where resolved_at is null and status in ('resolved', 'closed');
