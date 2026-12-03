import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../lib/session';
import { getAIConfig } from '../../../../lib/ai';
import { getSupabase } from '../../../../lib/db';
import { encryptAIKey } from '../../../../lib/ai-secrets';
import { PROVIDERS } from '../../../../lib/ai-provider';

export const runtime = 'nodejs';

export async function GET(request) {
  if (!(await getAdminSession(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const config = await getAIConfig(getSupabase());
    return NextResponse.json({
      configured: config.configured,
      enabled: config.enabled,
      provider: config.provider,
      model: config.model,
      baseUrl: config.baseUrl,
      instructions: config.instructions,
      keySource: config.keySource,
      hasStoredApiKey: config.hasStoredApiKey,
      keyError: config.keyError,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('AI status error:', error.message);
    return NextResponse.json({ error: 'Не удалось прочитать настройки ИИ. Проверьте подключение к базе данных.' }, { status: 500 });
  }
}

export async function PATCH(request) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  if (!['owner', 'admin'].includes(session.role)) return NextResponse.json({ error: 'Настройки ИИ доступны владельцу и администраторам.' }, { status: 403 });
  try {
    const body = await request.json();
    const provider = String(body.provider || '').trim().slice(0, 80);
    if (!PROVIDERS[provider]) return NextResponse.json({ error: 'Выберите провайдера из списка.' }, { status: 400 });
    const base_url = String(body.base_url || '').trim().replace(/\/+$/, '');
    const model = String(body.model || '').trim().slice(0, 120);
    const instructions = String(body.instructions || '').trim().slice(0, 4000);
    let parsedBaseUrl;
    try { parsedBaseUrl = new URL(base_url); } catch { parsedBaseUrl = null; }
    const secureBaseUrl = parsedBaseUrl?.protocol === 'https:';
    const localDevelopmentUrl = parsedBaseUrl?.protocol === 'http:'
      && ['localhost', '127.0.0.1'].includes(parsedBaseUrl.hostname);
    if (!provider || !model || (!secureBaseUrl && !(process.env.NODE_ENV !== 'production' && localDevelopmentUrl))) {
      return NextResponse.json({ error: 'Укажите провайдера, модель и HTTPS Base URL. HTTP разрешён только для localhost в режиме разработки.' }, { status: 400 });
    }
    if (typeof body.enabled !== 'boolean') return NextResponse.json({ error: 'Параметр включения ИИ задан некорректно.' }, { status: 400 });
    const supabase = getSupabase();
    const update = { id: 1, enabled: body.enabled, provider, base_url, model, instructions, updated_at: new Date().toISOString() };
    // Ключ вставляют из буфера: убираем пробелы, переводы строк и префикс «Bearer ».
    const submittedKey = String(body.api_key || '').trim().replace(/^Bearer\s+/i, '').replace(/\s+/g, '');
    if (submittedKey) {
      try {
        Object.assign(update, encryptAIKey(submittedKey));
      } catch (encryptError) {
        return NextResponse.json({ error: encryptError.message }, { status: 500 });
      }
    }
    if (body.clear_api_key === true && !submittedKey) {
      update.api_key_encrypted = null;
      update.api_key_iv = null;
      update.api_key_auth_tag = null;
    }
    const { data, error } = await supabase.from('ai_agent_settings').upsert(update)
      .select('enabled, provider, base_url, model, instructions, updated_at').single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ settings: data, keySaved: Boolean(submittedKey), keyCleared: body.clear_api_key === true && !submittedKey });
  } catch (error) {
    console.error('AI settings update error:', error.message);
    return NextResponse.json({ error: 'Не удалось сохранить настройки ИИ. Убедитесь, что актуальная SQL-схема применена.' }, { status: 500 });
  }
}
