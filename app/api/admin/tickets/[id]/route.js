import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../lib/db';
import { isAdminRequest } from '../../../../../lib/session';

export const runtime = 'nodejs';

export async function PATCH(request, { params }) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const { id } = await params;
    const body = await request.json();
    const allowedStatuses = ['new', 'accepted', 'in_progress', 'waiting_client', 'resolved', 'closed'];
    const update = { updated_at: new Date().toISOString() };
    if (body.status !== undefined) {
      if (!allowedStatuses.includes(body.status)) return NextResponse.json({ error: 'Недопустимый статус.' }, { status: 400 });
      update.status = body.status;
    }
    if (body.admin_reply !== undefined) {
      const reply = String(body.admin_reply).trim();
      if (reply.length > 4000) return NextResponse.json({ error: 'Ответ не должен превышать 4000 символов.' }, { status: 400 });
      update.admin_reply = reply || null;
      update.replied_at = reply ? new Date().toISOString() : null;
    }
    // Исполнитель: только активный сотрудник; пустое значение снимает назначение.
    if (body.assigned_to !== undefined) {
      const assignee = body.assigned_to ? String(body.assigned_to) : null;
      if (assignee) {
        const { data: staff } = await getSupabase().from('admin_users').select('id').eq('id', assignee).eq('is_active', true).maybeSingle();
        if (!staff) return NextResponse.json({ error: 'Исполнитель не найден или отключён.' }, { status: 400 });
      }
      update.assigned_to = assignee;
    }
    // Время первого ответа и решения нужно для аналитики и контроля сроков.
    const supabase = getSupabase();
    const { data: current, error: currentError } = await supabase.from('tickets').select('first_response_at').eq('id', id).single();
    if (currentError) throw new Error(currentError.message);
    if (body.admin_reply !== undefined && update.replied_at && !current?.first_response_at) update.first_response_at = update.replied_at;
    if (body.status !== undefined) update.resolved_at = ['resolved', 'closed'].includes(body.status) ? new Date().toISOString() : null;
    const { data, error } = await supabase.from('tickets').update(update).eq('id', id).select('id, status, admin_reply, replied_at, assigned_to, due_at').single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ ticket: data });
  } catch (error) {
    console.error('Ticket update error:', error.message);
    return NextResponse.json({ error: 'Не удалось сохранить изменения.' }, { status: 500 });
  }
}
