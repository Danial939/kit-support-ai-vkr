import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../../lib/db';
import { isAdminRequest } from '../../../../../../lib/session';
import { AIProviderError, getAIConfig } from '../../../../../../lib/ai';
import { callChatCompletion } from '../../../../../../lib/ai-provider';
import { buildDraftMessages, DRAFT_TONES } from '../../../../../../lib/reply-draft';

export const runtime = 'nodejs';

export async function POST(request, { params }) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const tone = DRAFT_TONES.includes(body.tone) ? body.tone : 'polite';
    const supabase = getSupabase();

    const { data: ticket, error } = await supabase.from('tickets')
      .select('id, subject, message, ai_summary, assigned_specialist:admin_users!tickets_assigned_to_fkey(display_name)')
      .eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!ticket) return NextResponse.json({ error: 'Заявка не найдена.' }, { status: 404 });

    const { data: thread } = await supabase.from('ticket_messages')
      .select('sender, content, created_at').eq('ticket_id', id).order('created_at', { ascending: true });

    const config = await getAIConfig(supabase);
    if (!config.enabled) return NextResponse.json({ error: 'ИИ-агент выключен. Включите его в настройках ИИ.' }, { status: 400 });
    if (!config.configured) return NextResponse.json({ error: 'API-ключ не настроен. Сохраните ключ в настройках ИИ.' }, { status: 400 });

    const text = await callChatCompletion(config, buildDraftMessages(ticket, tone, thread || []), {
      maxTokens: 700, temperature: 0.4, timeoutMs: 30000, expectJson: false,
    });
    return NextResponse.json({ text: String(text).trim().slice(0, 4000) }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Reply draft error:', error?.code || '', error?.message || '');
    const message = error instanceof AIProviderError ? error.userMessage : 'Не удалось сформировать ответ. Попробуйте ещё раз.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
