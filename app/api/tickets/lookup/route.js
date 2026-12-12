import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { enforceRateLimit } from '../../../../lib/security';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const { id, email } = await request.json();
    const ticketId = String(id || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json({ error: 'Укажите корректный email.' }, { status: 400 });
    }

    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 10, 600, 'ticket-lookup'))) {
      return NextResponse.json({ error: 'Слишком много попыток поиска. Попробуйте через 10 минут.' }, { status: 429 });
    }
    if (!ticketId) {
      const { data: tickets, error } = await supabase.from('tickets')
        .select('id,subject,created_at,status,clients!inner(email)')
        .eq('clients.email', normalizedEmail).order('created_at', { ascending: false }).limit(20);
      if (error) throw new Error(error.message);
      return NextResponse.json({ tickets: tickets || [] });
    }
    const { data, error } = await supabase.from('tickets')
      .select('id, created_at, status, admin_reply, replied_at, clients!inner(email)')
      .eq('id', ticketId).eq('clients.email', normalizedEmail).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: 'Заявка с таким номером и email не найдена.' }, { status: 404 });
    let messages = [];
    const { data: messageRows, error: messageError } = await supabase.from('ticket_messages')
      .select('id,sender,content,created_at').eq('ticket_id', data.id).order('created_at', { ascending: true });
    // A missing V6 table must not make the status page unavailable for old tickets.
    if (!messageError) messages = messageRows || [];
    return NextResponse.json({ ticket: {
      id: data.id,
      created_at: data.created_at,
      status: data.status,
      admin_reply: data.admin_reply,
      replied_at: data.replied_at,
      messages,
    } });
  } catch (error) {
    console.error('Ticket lookup error:', error.message);
    return NextResponse.json({ error: 'Не удалось проверить заявку. Проверьте настройки подключения к базе данных.' }, { status: 500 });
  }
}
