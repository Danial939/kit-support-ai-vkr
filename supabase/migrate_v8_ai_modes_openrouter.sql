-- V8: актуальная модель DeepSeek, режим ошибки ИИ и ограничения значений ai_mode.
-- Выполнить один раз в Supabase SQL Editor. Безопасно запускать повторно.
-- Заменяет migrate_v7_model_and_modes.sql (если он уже выполнен, повторный запуск не нужен, но не вреден).

-- 1. Модель: старые имена заменяются на актуальный идентификатор DeepSeek.
update public.ai_agent_settings
set model = 'deepseek-v4-flash', updated_at = now()
where id = 1 and provider = 'deepseek' and model in ('deepseek-flash', 'deepseek-chat', 'deepseek-reasoner');

-- 2. Режимы ИИ: допустимые значения и нормализация старых записей.
--    'error' — ИИ был настроен, но вернул ошибку; заявка в этом случае не передаётся.
update public.tickets set ai_mode = 'demo' where ai_mode not in ('ai', 'demo', 'fallback', 'error');
update public.ticket_intakes set ai_mode = 'demo' where ai_mode not in ('ai', 'demo', 'fallback', 'error');

alter table public.tickets drop constraint if exists tickets_ai_mode_check;
alter table public.tickets add constraint tickets_ai_mode_check check (ai_mode in ('ai', 'demo', 'fallback', 'error'));
alter table public.ticket_intakes drop constraint if exists ticket_intakes_ai_mode_check;
alter table public.ticket_intakes add constraint ticket_intakes_ai_mode_check check (ai_mode in ('ai', 'demo', 'fallback', 'error'));
