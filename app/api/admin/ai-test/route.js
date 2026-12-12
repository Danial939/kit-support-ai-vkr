import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../lib/session';
import { AIProviderError, getAIConfig, testAIConnection } from '../../../../lib/ai';
import { getSupabase } from '../../../../lib/db';
import { providerDefaults } from '../../../../lib/ai-provider';

export const runtime = 'nodejs';

export async function POST(request) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  if (!['owner', 'admin'].includes(session.role)) {
    return NextResponse.json({ error: 'Проверять подключение ИИ могут владелец и администратор.' }, { status: 403 });
  }

  const config = await getAIConfig(getSupabase());
  if (!config.enabled) return NextResponse.json({ error: 'ИИ-агент выключен. Включите его в настройках.' }, { status: 400 });
  if (config.keyError) return NextResponse.json({ error: config.keyError, code: 'key_decrypt' }, { status: 500 });
  if (!config.configured) return NextResponse.json({ error: 'API-ключ не настроен. Сначала сохраните ключ в разделе «Настройки ИИ».' }, { status: 400 });
  if (!config.baseUrl) return NextResponse.json({ error: 'Не указан Base URL провайдера.' }, { status: 400 });

  try {
    const answer = await testAIConnection(config);
    if (!answer) {
      return NextResponse.json({ error: 'Провайдер ответил, но не вернул текст. Проверьте, что выбранная модель поддерживает чат.' }, { status: 502 });
    }
    return NextResponse.json({
      ok: true,
      provider: providerDefaults(config.provider).label,
      model: config.model,
      message: `Подключение работает. Ответ модели: ${answer}`,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    // Тела ответов провайдера не возвращаются: только понятное описание ошибки.
    const message = error instanceof AIProviderError ? error.userMessage : 'Не удалось проверить подключение. Попробуйте позже.';
    const status = error instanceof AIProviderError && error.code === 'unavailable' ? 503 : 502;
    return NextResponse.json({ error: message, code: error?.code || 'unknown', provider: providerDefaults(config.provider).label }, { status });
  }
}
