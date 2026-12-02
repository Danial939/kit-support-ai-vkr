import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const { id, email } = await request.json();
    const ticketId = String(id || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!ticketId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return NextResponse.json({ error: 'Укажите номер заявки и корректный email.' }, { status: 400 });
    }
    const supabase = getSupabase();
    const { data, error } = await supabase.from('tickets')
      .select('id, created_at, status, admin_reply, replied_at, clients!inner(email), ticket_messages(id,sender,content,created_at)')
      .eq('id', ticketId).eq('clients.email', normalizedEmail).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: 'Заявка с таким номером и email не найдена.' }, { status: 404 });
    const messages = [...(data.ticket_messages || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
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
