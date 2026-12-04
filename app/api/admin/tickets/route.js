import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { isAdminRequest } from '../../../../lib/session';

export const runtime = 'nodejs';

export async function GET(request) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase.from('tickets')
      .select('*, clients(full_name,email), client_websites(url), assigned_specialist:admin_users!tickets_assigned_to_fkey(id,display_name,role), ticket_intakes(id, ticket_intake_messages(id,sender,content,created_at))')
      .order('created_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    const tickets = data || [];
    const ids = tickets.map((ticket) => ticket.id);
    let messagesByTicket = {};
    if (ids.length) {
      const { data: messages, error: messageError } = await supabase.from('ticket_messages')
        .select('id,ticket_id,sender,content,created_at').in('ticket_id', ids).order('created_at', { ascending: true });
      if (!messageError) messagesByTicket = (messages || []).reduce((result, message) => {
        (result[message.ticket_id] ||= []).push(message);
        return result;
      }, {});
    }
    return NextResponse.json({ tickets: tickets.map((ticket) => ({ ...ticket, ticket_messages: messagesByTicket[ticket.id] || [] })) }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Admin ticket list error:', error.message);
    return NextResponse.json({ error: 'Не удалось загрузить заявки. Проверьте подключение к базе данных и SQL-схему.' }, { status: 500 });
  }
}
