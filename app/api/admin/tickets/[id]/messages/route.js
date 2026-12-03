import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../../lib/db';
import { isAdminRequest } from '../../../../../../lib/session';
import { redactSensitiveText } from '../../../../../../lib/intake-workflow';

export const runtime = 'nodejs';

export async function POST(request, { params }) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const { id } = await params;
    const content = redactSensitiveText(String((await request.json()).message || '').trim());
    if (content.length < 2 || content.length > 4000) return NextResponse.json({ error: 'Сообщение должно содержать от 2 до 4000 символов.' }, { status: 400 });
    const supabase = getSupabase();
    const { error } = await supabase.from('ticket_messages').insert({ ticket_id: id, sender: 'admin', content });
    if (error) throw error;
    const { error: updateError } = await supabase.from('tickets').update({ admin_reply: content, replied_at: new Date().toISOString(), status: 'waiting_client', updated_at: new Date().toISOString() }).eq('id', id);
    if (updateError) throw updateError;
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error('Admin ticket message error:', error.message);
    return NextResponse.json({ error: 'Не удалось отправить сообщение клиенту.' }, { status: 500 });
  }
}
