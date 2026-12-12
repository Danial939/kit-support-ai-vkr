import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../lib/db';
import { enforceRateLimit } from '../../../../../lib/security';
import { redactSensitiveText } from '../../../../../lib/intake-workflow';

export const runtime = 'nodejs';

async function getTicketForClient(supabase, id, email) {
  return supabase.from('tickets').select('id, status, clients!inner(email)')
    .eq('id', id).eq('clients.email', String(email || '').trim().toLowerCase()).maybeSingle();
}

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const content = redactSensitiveText(String(body.message || '').trim());
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || content.length < 2 || content.length > 4000) {
      return NextResponse.json({ error: 'Укажите корректный email и сообщение от 2 до 4000 символов.' }, { status: 400 });
    }
    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 30, 600, 'ticket-messages'))) return NextResponse.json({ error: 'Слишком много сообщений. Попробуйте позже.' }, { status: 429 });
    const { data: ticket, error: ticketError } = await getTicketForClient(supabase, id, email);
    if (ticketError) throw ticketError;
    if (!ticket) return NextResponse.json({ error: 'Заявка не найдена.' }, { status: 404 });
    if (['resolved', 'closed'].includes(ticket.status)) return NextResponse.json({ error: 'Заявка уже завершена. Для новой задачи создайте новое обращение.' }, { status: 409 });
    const { error } = await supabase.from('ticket_messages').insert({ ticket_id: id, sender: 'client', content });
    if (error) throw error;
    await supabase.from('tickets').update({ updated_at: new Date().toISOString() }).eq('id', id);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error('Client ticket message error:', error.message);
    return NextResponse.json({ error: 'Не удалось отправить сообщение.' }, { status: 500 });
  }
}
