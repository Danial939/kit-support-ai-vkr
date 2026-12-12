-- V15: сроки исполнения, время первого ответа и решения, данные для аналитики.
-- Распределение по специалистам уже есть в migrate_v11 (assigned_to); здесь колонка добавляется, только если её нет.
-- Выполнить один раз в Supabase SQL Editor. Безопасно запускать повторно.

alter table public.tickets add column if not exists assigned_to uuid references public.admin_users(id) on delete set null;
alter table public.tickets add column if not exists due_at timestamptz;
alter table public.tickets add column if not exists first_response_at timestamptz;
alter table public.tickets add column if not exists resolved_at timestamptz;

create index if not exists tickets_due_at_idx on public.tickets (due_at);
create index if not exists tickets_created_at_idx on public.tickets (created_at);

-- Срок ставится автоматически при создании заявки (в том числе функцией submit_intake_to_specialist),
-- поэтому существующий код передачи заявки менять не нужно.
create or replace function public.set_ticket_due_at() returns trigger
language plpgsql as $$
begin
  if new.due_at is null then
    new.due_at := new.created_at + case new.ai_priority
      when 'Критический' then interval '4 hours'
      when 'Высокий' then interval '24 hours'
      when 'Низкий' then interval '120 hours'
      else interval '72 hours' end;
  end if;
  return new;
end $$;

drop trigger if exists tickets_set_due_at on public.tickets;
create trigger tickets_set_due_at before insert on public.tickets
  for each row execute function public.set_ticket_due_at();

-- Заявкам, созданным до миграции, проставляем срок, первый ответ и дату решения.
update public.tickets set due_at = created_at + case ai_priority
  when 'Критический' then interval '4 hours'
  when 'Высокий' then interval '24 hours'
  when 'Низкий' then interval '120 hours'
  else interval '72 hours' end
where due_at is null;
update public.tickets set first_response_at = replied_at where first_response_at is null and replied_at is not null;
update public.tickets set resolved_at = updated_at where resolved_at is null and status in ('resolved', 'closed');
