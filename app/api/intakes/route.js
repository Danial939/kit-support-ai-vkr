import { NextResponse } from 'next/server';
import { getSupabase } from '../../../lib/db';
import { enforceRateLimit } from '../../../lib/security';
import { checkEmailDeliverable } from '../../../lib/email';
import { consumeVerifiedEmail } from '../../../lib/email-verification';
import { buildAndSaveAssistantTurn, validateContactAndRequest } from '../../../lib/intake-workflow';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const body = await request.json();
    if (body.company_website) return NextResponse.json({ error: 'Не удалось начать обращение.' }, { status: 400 });
    const contact = validateContactAndRequest(body);
    if ((await checkEmailDeliverable(contact.email)) === 'invalid') {
      return NextResponse.json({ error: 'Почтовый домен не найден или не принимает письма. Проверьте адрес электронной почты.' }, { status: 400 });
    }
    const supabase = getSupabase();
    const allowed = await enforceRateLimit(supabase, request, 10, 600, 'intake-create');
    if (!allowed) return NextResponse.json({ error: 'Слишком много новых обращений с этого подключения. Попробуйте позже.' }, { status: 429 });
    if (!(await consumeVerifiedEmail(supabase, contact.email))) {
      return NextResponse.json({ error: 'Подтвердите почту: запросите код и введите его из письма.' }, { status: 400 });
    }

    const { data: client, error: clientError } = await supabase.from('clients')
      .upsert({ full_name: contact.client_name, email: contact.email, updated_at: new Date().toISOString() }, { onConflict: 'email' })
      .select('id, full_name, email').single();
    if (clientError) throw new Error(clientError.message);

    let clientWebsiteId = null;
    if (contact.website_url) {
      const { data: site, error: siteError } = await supabase.from('client_websites')
        .upsert({ client_id: client.id, url: contact.website_url }, { onConflict: 'client_id,url' })
        .select('id').single();
      if (siteError) throw new Error(siteError.message);
      clientWebsiteId = site.id;
    }

    const { data: intake, error: intakeError } = await supabase.from('ticket_intakes').insert({
      client_id: client.id,
      client_website_id: clientWebsiteId,
      subject: contact.subject,
      initial_message: contact.message,
state: 'collecting',
expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }).select('id, subject, client_website_id, client_id, created_at').single();
    if (intakeError) throw new Error(intakeError.message);

    const { error: firstMessageError } = await supabase.from('ticket_intake_messages').insert({
      intake_id: intake.id, sender: 'client', content: contact.message,
    });
    if (firstMessageError) throw new Error(firstMessageError.message);

    const enrichedIntake = { ...intake, clients: client, client_websites: contact.website_url ? { url: contact.website_url } : null };
    const turn = await buildAndSaveAssistantTurn(supabase, enrichedIntake, [{ role: 'user', content: contact.message }]);
    const { data: messages, error: messagesError } = await supabase.from('ticket_intake_messages')
      .select('id, sender, content, created_at').eq('intake_id', intake.id).order('created_at', { ascending: true });
    if (messagesError) throw new Error(messagesError.message);

    return NextResponse.json({
      intake_id: intake.id,
      state: turn.ready_for_handoff ? 'ready' : 'collecting',
      messages,
      analysis: {
        category: turn.category, priority: turn.priority, summary: turn.summary,
        structured_request: turn.structured_request,
        completeness_score: turn.completeness_score,
        mode: turn.mode, provider: turn.provider,
      },
    }, { status: 201 });
  } catch (error) {
    console.error('Intake start error:', error.message);
    const detail = String(error.message || '');
    const missingDb = /SUPABASE|relation .* does not exist|ticket_intakes|ticket_intake_messages|Не настроена база/i.test(detail);
    const validationError = /^(Укажите|Проверьте|Тема|Описание|Адрес)/.test(detail);
    return NextResponse.json({
      error: missingDb
        ? 'Не настроена база данных для диалога. Проверьте Supabase и выполните миграцию supabase/migrate_v3_workflow.sql.'
        : (detail.startsWith('Укажите') || detail.startsWith('Проверьте') || detail.startsWith('Тема') || detail.startsWith('Описание') || detail.startsWith('Адрес') ? detail : 'Не удалось начать уточнение обращения. Проверьте подключение к базе данных и попробуйте ещё раз.'),
    }, { status: missingDb ? 500 : validationError ? 400 : 500 });
  }
}
