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

    const handoffSummary = `${force ? 'ЗАЯВКА ПЕРЕДАНА КЛИЕНТОМ ДО ЗАВЕРШЕНИЯ УТОЧНЕНИЯ.\n\n' : ''}${handoff}\n\nОРИГИНАЛЬНЫЙ ДИАЛОГ:\n${conversation}`;
    const { data: rows, error: transferError } = await supabase.rpc('submit_intake_to_specialist', {
      p_intake_id: intake.id,
      p_email: email,
      p_force: force,
      p_handoff_summary: handoffSummary,
    });
    if (transferError) {
      if (/submit_intake_to_specialist|function .* does not exist/i.test(transferError.message)) {
        throw new Error('DB_MIGRATION_REQUIRED');
      }
      if (/INTAKE_EXPIRED/i.test(transferError.message)) {
        return NextResponse.json({ error: 'Срок черновика истёк. Начните новое обращение.', expired: true }, { status: 410 });
      }
      if (/INTAKE_NOT_READY/i.test(transferError.message)) {
        return NextResponse.json({ error: 'ИИ ещё не подтвердил полноту заявки. Продолжите диалог и ответьте на уточняющие вопросы.' }, { status: 409 });
      }
      throw new Error(transferError.message);
    }
    const transfer = rows?.[0];
    if (!transfer?.ticket_id) throw new Error('TRANSFER_RESULT_EMPTY');

    return NextResponse.json({
      id: transfer.ticket_id,
      created_at: transfer.ticket_created_at,
      category: intake.ai_category,
      priority: intake.ai_priority,
      forced: force,
      already_submitted: transfer.already_submitted,
      specialist: transfer.specialist_name ? { id: transfer.specialist_id, name: transfer.specialist_name } : null,
    }, { status: transfer.already_submitted ? 200 : 201 });
  } catch (error) {
    console.error('Intake submit error:', error.message);
    const migrationRequired = error.message === 'DB_MIGRATION_REQUIRED';
    return NextResponse.json({ error: migrationRequired
      ? 'Передача заявок ещё не настроена в базе данных. Выполните миграцию migrate_v11_atomic_handoff.sql.'
      : 'Не удалось передать заявку специалисту. Диалог сохранён; безопасно повторите попытку.' }, { status: 500 });
  }
}
