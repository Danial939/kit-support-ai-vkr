import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { isAdminRequest } from '../../../../lib/session';

export const runtime = 'nodejs';

export async function GET(request) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const { data, error } = await getSupabase().from('tickets')
      .select('*, clients(full_name,email), client_websites(url), ticket_messages(id,sender,content,created_at), ticket_intakes(id, ticket_intake_messages(id,sender,content,created_at))')
      .order('created_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    return NextResponse.json({ tickets: data || [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Admin ticket list error:', error.message);
    return NextResponse.json({ error: 'Не удалось загрузить заявки. Проверьте подключение к базе данных и SQL-схему.' }, { status: 500 });
  }
}
