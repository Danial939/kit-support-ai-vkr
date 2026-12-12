-- Add server-encrypted provider API-key storage to an existing v3 database.
-- Safe to run more than once. Keep SESSION_SECRET stable after saving a key.
alter table public.ai_agent_settings add column if not exists api_key_encrypted text;
alter table public.ai_agent_settings add column if not exists api_key_iv text;
alter table public.ai_agent_settings add column if not exists api_key_auth_tag text;
