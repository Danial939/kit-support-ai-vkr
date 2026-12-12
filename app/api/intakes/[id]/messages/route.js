import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../lib/db';
import { enforceRateLimit } from '../../../../../lib/security';
import { buildAndSaveAssistantTurn, getIntakeForClient, redactSensitiveText } from '../../../../../lib/intake-workflow';

export const runtime = 'nodejs';

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const message = redactSensitiveText(String(body.message || '').trim());
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Проверьте email, указанный в начале обращения.' }, { status: 400 });
    if (message.length < 2 || message.length > 2500) return NextResponse.json({ error: 'Сообщение должно содержать от 2 до 2500 символов.' }, { status: 400 });

    const supabase = getSupabase();
    const allowed = await enforceRateLimit(supabase, request, 80, 600, 'intake-messages');
    if (!allowed) return NextResponse.json({ error: 'Слишком много сообщений. Попробуйте немного позже.' }, { status: 429 });
    const intake = await getIntakeForClient(supabase, id, email);
    if (!intake || intake.state === 'submitted' || intake.state === 'expired') {
      return NextResponse.json({ error: 'Диалог не найден или уже передан специалисту.' }, { status: 404 });
    }
    if (new Date(intake.expires_at).getTime() < Date.now()) {
      await supabase.from('ticket_intakes').update({ state: 'expired' }).eq('id', id);
      return NextResponse.json({ error: 'Срок этого черновика обращения истёк. Пожалуйста, начните новое обращение.' }, { status: 410 });
    }

    const { count: clientMessageCount, error: countError } = await supabase.from('ticket_intake_messages')
      .select('id', { count: 'exact', head: true }).eq('intake_id', id).eq('sender', 'client');
    if (countError) throw new Error(countError.message);
    if ((clientMessageCount || 0) >= 16) return NextResponse.json({ error: 'Достигнут лимит сообщений в одном уточнении. Можно подтвердить собранную информацию или начать новую заявку.' }, { status: 400 });

    const { error: insertError } = await supabase.from('ticket_intake_messages').insert({ intake_id: id, sender: 'client', content: message });
    if (insertError) throw new Error(insertError.message);
    const { data: rows, error: historyError } = await supabase.from('ticket_intake_messages')
      .select('sender, content').eq('intake_id', id).order('created_at', { ascending: true });
    if (historyError) throw new Error(historyError.message);
    const history = (rows || []).map((row) => ({ role: row.sender === 'assistant' ? 'assistant' : 'user', content: row.content }));
    const turn = await buildAndSaveAssistantTurn(supabase, intake, history);
    const { data: messages, error: messagesError } = await supabase.from('ticket_intake_messages')
      .select('id, sender, content, created_at').eq('intake_id', id).order('created_at', { ascending: true });
    if (messagesError) throw new Error(messagesError.message);

    return NextResponse.json({
      state: turn.ready_for_handoff ? 'ready' : 'collecting',
      messages,
      analysis: {
        category: turn.category, priority: turn.priority, summary: turn.summary,
        structured_request: turn.structured_request,
        completeness_score: turn.completeness_score,
        mode: turn.mode, provider: turn.provider,
      },
    });
  } catch (error) {
    console.error('Intake message error:', error.message);
    return NextResponse.json({ error: 'Не удалось продолжить диалог. Ваши предыдущие сообщения сохранены; попробуйте ещё раз.' }, { status: 500 });
  }
}
