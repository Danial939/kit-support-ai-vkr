import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../lib/db';
import { enforceRateLimit } from '../../../../../lib/security';
import { getIntakeForClient, createHandoffSummary } from '../../../../../lib/intake-workflow';

export const runtime = 'nodejs';

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const force = body.force === true;
    if (body.confirmed !== true && !force) return NextResponse.json({ error: 'Подтвердите, что итоговая сводка верна.' }, { status: 400 });

    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 20, 600, 'intake-submit'))) {
      return NextResponse.json({ error: 'Слишком много попыток передачи заявки. Попробуйте позже.' }, { status: 429 });
    }
    const intake = await getIntakeForClient(supabase, id, email);
    if (!intake) return NextResponse.json({ error: 'Обращение не найдено.' }, { status: 404 });

    const { data: existing } = await supabase.from('tickets').select('id, created_at').eq('intake_id', id).maybeSingle();
    if (existing) return NextResponse.json({ id: existing.id, created_at: existing.created_at, already_submitted: true });

    if (intake.state === 'expired' || new Date(intake.expires_at).getTime() < Date.now()) {
      await supabase.from('ticket_intakes').update({ state: 'expired', updated_at: new Date().toISOString() }).eq('id', id);
      return NextResponse.json({ error: 'Срок черновика истёк. Начните новое обращение.', expired: true }, { status: 410 });
    }
    if (!force && (intake.state !== 'ready' || Number(intake.ai_completeness_score) < 80 || (intake.ai_missing_questions || []).length > 0)) {
      return NextResponse.json({ error: 'ИИ ещё не подтвердил полноту заявки. Продолжите диалог и ответьте на уточняющие вопросы.' }, { status: 409 });
    }

    const messagesQuery = await supabase.from('ticket_intake_messages')
      .select('sender, content').eq('intake_id', id).order('created_at', { ascending: true });
    if (messagesQuery.error) throw new Error(messagesQuery.error.message);
    const conversation = (messagesQuery.data || []).map((item) => `${item.sender === 'client' ? 'Клиент' : 'ИИ'}: ${item.content}`).join('\n\n');
    const handoff = createHandoffSummary(intake, {
      category: intake.ai_category,
      priority: intake.ai_priority,
      summary: intake.ai_summary,
      structured_request: intake.ai_structured_request,
    });

    const { data: ticket, error: ticketError } = await supabase.from('tickets').insert({
      intake_id: intake.id,
      client_id: intake.client_id,
      client_website_id: intake.client_website_id,
      subject: intake.subject,
      message: intake.initial_message,
      ai_category: intake.ai_category,
      ai_priority: intake.ai_priority,
      ai_summary: intake.ai_summary,
      ai_missing_info: intake.ai_missing_questions || [],
      ai_suggested_reply: intake.ai_suggested_reply || 'Спасибо за подробное описание. Заявка передана специалисту на проверку.',
      ai_structured_request: intake.ai_structured_request || {},
      ai_completeness_score: intake.ai_completeness_score,
      ai_mode: intake.ai_mode,
      ai_provider: intake.ai_provider,
      ai_model: intake.ai_model,
      handoff_summary: `${force ? 'ЗАЯВКА ПЕРЕДАНА КЛИЕНТОМ ДО ЗАВЕРШЕНИЯ УТОЧНЕНИЯ.\n\n' : ''}${handoff}\n\nДИАЛОГ УТОЧНЕНИЯ:\n${conversation}`.slice(0, 16000),
      status: 'new',
    }).select('id, created_at').single();
    if (ticketError) throw new Error(ticketError.message);

    const { error: messageUpdateError } = await supabase.from('ticket_intake_messages').update({ ticket_id: ticket.id }).eq('intake_id', id);
    if (messageUpdateError) throw new Error(messageUpdateError.message);
    const { error: intakeUpdateError } = await supabase.from('ticket_intakes').update({ state: 'submitted', updated_at: new Date().toISOString() }).eq('id', id);
    if (intakeUpdateError) throw new Error(intakeUpdateError.message);

    return NextResponse.json({ id: ticket.id, created_at: ticket.created_at, category: intake.ai_category, priority: intake.ai_priority, forced: force }, { status: 201 });
  } catch (error) {
    console.error('Intake submit error:', error.message);
    return NextResponse.json({ error: 'Не удалось передать заявку специалисту. Диалог сохранён; попробуйте подтвердить отправку ещё раз.' }, { status: 500 });
  }
}
