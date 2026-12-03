import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { enforceRateLimit } from '../../../../lib/security';
import { getIntakeForClient } from '../../../../lib/intake-workflow';

export const runtime = 'nodejs';

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const email = new URL(request.url).searchParams.get('email') || '';
    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 60, 600, 'intake-read'))) {
      return NextResponse.json({ error: 'Слишком много попыток восстановления. Попробуйте позже.' }, { status: 429 });
    }
    const intake = await getIntakeForClient(supabase, id, email);
    if (!intake) return NextResponse.json({ error: 'Черновик обращения не найден.' }, { status: 404 });
    if (intake.state === 'submitted') {
      const { data: ticket } = await supabase.from('tickets').select('id, created_at, status').eq('intake_id', id).maybeSingle();
      return NextResponse.json({ submitted: true, ticket });
    }
    if (intake.state === 'expired' || new Date(intake.expires_at).getTime() < Date.now()) {
      if (intake.state !== 'expired') await supabase.from('ticket_intakes').update({ state: 'expired' }).eq('id', id);
      return NextResponse.json({ error: 'Срок этого черновика истёк. Начните новое обращение.', expired: true }, { status: 410 });
    }
    const { data: messages, error } = await supabase.from('ticket_intake_messages')
      .select('id, sender, content, created_at').eq('intake_id', id).order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({
      intake: { id: intake.id, email: intake.clients.email, state: intake.state, subject: intake.subject, expires_at: intake.expires_at },
      messages: messages || [],
      analysis: {
        category: intake.ai_category, priority: intake.ai_priority, summary: intake.ai_summary,
        structured_request: intake.ai_structured_request, completeness_score: intake.ai_completeness_score,
        mode: intake.ai_mode, provider: intake.ai_provider,
      },
    });
  } catch (error) {
    console.error('Intake restore error:', error.message);
    return NextResponse.json({ error: 'Не удалось восстановить черновик обращения.' }, { status: 500 });
  }
}
