import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../../lib/db';
import { isAdminRequest } from '../../../../../lib/session';
import { OPEN_STATUSES } from '../../../../../lib/sla';

export const runtime = 'nodejs';

// Автоматическое распределение: каждая открытая заявка без исполнителя получает
// активного сотрудника с наименьшим числом открытых заявок. Срочные (по приоритету) — первыми.
const PRIORITY_ORDER = { 'Критический': 0, 'Высокий': 1, 'Средний': 2, 'Низкий': 3 };

export async function POST(request) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const supabase = getSupabase();
    const { data: staff, error: staffError } = await supabase.from('admin_users')
      .select('id, display_name').eq('is_active', true);
    if (staffError) throw new Error(staffError.message);
    if (!staff?.length) return NextResponse.json({ error: 'Нет активных сотрудников для распределения.' }, { status: 400 });

    const { data: tickets, error: ticketError } = await supabase.from('tickets')
      .select('id, ai_priority, assigned_to, status, created_at')
      .in('status', OPEN_STATUSES).order('created_at', { ascending: true });
    if (ticketError) throw new Error(ticketError.message);

    const load = Object.fromEntries(staff.map((person) => [person.id, 0]));
    for (const ticket of tickets || []) if (ticket.assigned_to && ticket.assigned_to in load) load[ticket.assigned_to] += 1;

    const unassigned = (tickets || [])
      .filter((ticket) => !ticket.assigned_to)
      .sort((a, b) => (PRIORITY_ORDER[a.ai_priority] ?? 2) - (PRIORITY_ORDER[b.ai_priority] ?? 2));

    const assignments = [];
    for (const ticket of unassigned) {
      const target = staff.reduce((best, person) => (load[person.id] < load[best.id] ? person : best), staff[0]);
      load[target.id] += 1;
      assignments.push({ ticketId: ticket.id, assigneeId: target.id });
    }
    for (const item of assignments) {
      const { error } = await supabase.from('tickets').update({ assigned_to: item.assigneeId, updated_at: new Date().toISOString() }).eq('id', item.ticketId);
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ assigned: assignments.length });
  } catch (error) {
    console.error('Distribution error:', error.message);
    return NextResponse.json({ error: 'Не удалось распределить заявки.' }, { status: 500 });
  }
}
