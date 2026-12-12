-- V10: вместо случайного бесплатного маршрутизатора фиксируем текстовую модель.
-- Это предотвращает случаи, когда openrouter/free выбирает reasoning-модель
-- и весь лимит ответа расходуется до выдачи текста клиенту.
-- Безопасно запускать повторно.

update public.ai_agent_settings
set
  provider = 'openrouter',
  base_url = 'https://openrouter.ai/api/v1',
  model = 'baidu/ernie-5.5-flash-preview:free',
  updated_at = now()
where id = 1
  and provider = 'openrouter'
  and model = 'openrouter/free';
