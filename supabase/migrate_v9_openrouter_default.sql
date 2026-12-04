-- V9: OpenRouter становится основным ИИ-провайдером нового проекта.
-- Выполните один раз в Supabase SQL Editor. Скрипт безопасно запускать повторно.
--
-- Уже настроенные интеграции не затрагиваются: обновляется только стандартная
-- конфигурация DeepSeek без сохранённого ключа.

update public.ai_agent_settings
set
  provider = 'openrouter',
  base_url = 'https://openrouter.ai/api/v1',
  model = 'baidu/ernie-5.5-flash-preview:free',
  updated_at = now()
where id = 1
  and provider = 'deepseek'
  and coalesce(nullif(api_key_encrypted, ''), '') = '';

