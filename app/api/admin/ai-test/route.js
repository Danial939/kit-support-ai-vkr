import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../lib/session';
import { getAIConfig } from '../../../../lib/ai';
import { getSupabase } from '../../../../lib/db';

export const runtime = 'nodejs';

export async function POST(request) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  if (!['owner', 'admin'].includes(session.role)) {
    return NextResponse.json({ error: 'Проверять подключение ИИ могут владелец и администратор.' }, { status: 403 });
  }

  try {
    const config = await getAIConfig(getSupabase());
    if (!config.enabled) return NextResponse.json({ error: 'ИИ-агент выключен. Включите его в настройках.' }, { status: 400 });
    if (!config.configured) return NextResponse.json({ error: 'API-ключ не настроен. Сначала сохраните ключ в разделе «Настройки ИИ».' }, { status: 400 });

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: 'Ты проверяешь соединение. Ответь коротко на русском языке.' },
          { role: 'user', content: 'Напиши: «Подключение ИИ успешно».' },
        ],
        temperature: 0,
        max_tokens: 40,
        stream: false,
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      // Do not return or log provider response bodies: they may contain sensitive diagnostics.
      const message = response.status === 401 || response.status === 403
        ? 'Провайдер отклонил API-ключ. Проверьте ключ и сохраните его повторно.'
        : response.status === 404
          ? 'Провайдер не нашёл модель или endpoint. Проверьте Base URL и название модели.'
          : response.status === 429
            ? 'Провайдер ограничил запросы или баланс/лимит исчерпан. Проверьте тариф и лимиты API.'
            : `Провайдер вернул ошибку HTTP ${response.status}. Проверьте настройки и попробуйте ещё раз.`;
      return NextResponse.json({ error: message }, { status: 502 });
    }

    const result = await response.json();
    const answer = String(result.choices?.[0]?.message?.content || '').trim();
    if (!answer) return NextResponse.json({ error: 'Провайдер ответил, но не вернул текст. Проверьте совместимость модели.' }, { status: 502 });

    return NextResponse.json({
      ok: true,
      provider: config.provider,
      model: config.model,
      message: `Подключение работает. Ответ модели: ${answer.slice(0, 180)}`,
    }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('AI connection test failed:', error.name || 'Error');
    return NextResponse.json({ error: 'Не удалось проверить подключение. Проверьте интернет-соединение, Base URL и настройки сервера.' }, { status: 502 });
  }
}
