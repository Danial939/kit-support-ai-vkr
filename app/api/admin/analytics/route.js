import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { isAdminRequest } from '../../../../lib/session';
import { OPEN_STATUSES, isOverdue } from '../../../../lib/sla';

export const runtime = 'nodejs';

const STATUS_LABELS = { new: 'Новая', accepted: 'Принята', in_progress: 'В работе', waiting_client: 'Ожидает клиента', resolved: 'Решена', closed: 'Закрыта' };
const DAY_MS = 24 * 3600 * 1000;

function parseDate(value, fallback) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return fallback;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function average(values) {
  return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : null;
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const url = new URL(request.url);
    const now = new Date();
    const to = parseDate(url.searchParams.get('to'), new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
    const from = parseDate(url.searchParams.get('from'), new Date(to.getTime() - 29 * DAY_MS));
    const toExclusive = new Date(to.getTime() + DAY_MS);
    if (from > to) return NextResponse.json({ error: 'Дата начала позже даты окончания.' }, { status: 400 });
    if (to - from > 366 * DAY_MS) return NextResponse.json({ error: 'Период не должен превышать один год.' }, { status: 400 });

    const supabase = getSupabase();
    const { data, error } = await supabase.from('tickets')
      .select('id, created_at, subject, ai_category, ai_priority, status, due_at, resolved_at, first_response_at, assigned_to, clients(full_name, email), assignee:admin_users!tickets_assigned_to_fkey(display_name)')
      .gte('created_at', from.toISOString()).lt('created_at', toExclusive.toISOString())
      .order('created_at', { ascending: true }).limit(5000);
    if (error) throw new Error(error.message);
    const tickets = data || [];

    const { count: overdueOpenTotal, error: overdueError } = await supabase.from('tickets')
      .select('id', { count: 'exact', head: true }).in('status', OPEN_STATUSES).lt('due_at', now.toISOString());
    if (overdueError) throw new Error(overdueError.message);

    const countBy = (key) => tickets.reduce((result, ticket) => {
      const value = ticket[key] || 'Не указано';
      result[value] = (result[value] || 0) + 1;
      return result;
    }, {});

    const byStatus = Object.fromEntries(Object.keys(STATUS_LABELS).map((key) => [STATUS_LABELS[key], tickets.filter((ticket) => ticket.status === key).length]));

    const assigneeMap = new Map();
    for (const ticket of tickets) {
      const name = ticket.assignee?.display_name || 'Без исполнителя';
      if (!assigneeMap.has(name)) assigneeMap.set(name, { name, total: 0, resolved: 0, overdue: 0 });
      const row = assigneeMap.get(name);
      row.total += 1;
      if (['resolved', 'closed'].includes(ticket.status)) row.resolved += 1;
      if (isOverdue(ticket, now)) row.overdue += 1;
    }

    const resolved = tickets.filter((ticket) => ticket.resolved_at);
    const onTime = resolved.filter((ticket) => ticket.due_at && new Date(ticket.resolved_at) <= new Date(ticket.due_at));
    const daily = {};
    for (let day = new Date(from); day <= to; day = new Date(day.getTime() + DAY_MS)) daily[day.toISOString().slice(0, 10)] = 0;
    for (const ticket of tickets) daily[ticket.created_at.slice(0, 10)] = (daily[ticket.created_at.slice(0, 10)] || 0) + 1;

    const summary = {
      period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) },
      total: tickets.length,
      open: tickets.filter((ticket) => OPEN_STATUSES.includes(ticket.status)).length,
      overdueOpen: overdueOpenTotal || 0,
      unassigned: tickets.filter((ticket) => !ticket.assigned_to && OPEN_STATUSES.includes(ticket.status)).length,
      resolvedInPeriod: resolved.length,
      slaOnTimePercent: resolved.length ? Math.round((onTime.length / resolved.length) * 1000) / 10 : null,
      avgFirstResponseHours: average(tickets.filter((ticket) => ticket.first_response_at).map((ticket) => (new Date(ticket.first_response_at) - new Date(ticket.created_at)) / 3600000)),
      avgResolutionHours: average(resolved.map((ticket) => (new Date(ticket.resolved_at) - new Date(ticket.created_at)) / 3600000)),
      byStatus,
      byCategory: countBy('ai_category'),
      byPriority: countBy('ai_priority'),
      byAssignee: [...assigneeMap.values()].sort((a, b) => b.total - a.total),
      daily,
    };

    if (url.searchParams.get('format') === 'csv') {
      const header = ['Номер', 'Дата создания', 'Тема', 'Клиент', 'Категория', 'Приоритет', 'Статус', 'Исполнитель', 'Срок', 'Решена', 'Просрочена'];
      const rows = tickets.map((ticket) => [
        ticket.id.slice(0, 8), ticket.created_at, ticket.subject, ticket.clients?.full_name || '',
        ticket.ai_category || '', ticket.ai_priority || '', STATUS_LABELS[ticket.status] || ticket.status,
        ticket.assignee?.display_name || 'Без исполнителя', ticket.due_at || '', ticket.resolved_at || '',
        isOverdue(ticket, now) ? 'да' : 'нет',
      ]);
      const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n');
      return new NextResponse(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="tickets_${summary.period.from}_${summary.period.to}.csv"`,
          'Cache-Control': 'no-store, max-age=0',
        },
      });
    }
    return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Analytics error:', error.message);
    // Чаще всего причина в том, что не выполнены миграции v11 (исполнитель) или v15 (сроки).
    if (/does not exist|could not find|relationship|column/i.test(error.message)) {
      return NextResponse.json({ error: 'В базе не хватает полей для аналитики. Выполните в Supabase SQL Editor миграции migrate_v11_atomic_handoff.sql и migrate_v15_assignment_sla_analytics.sql, затем обновите страницу.' }, { status: 500 });
    }
    return NextResponse.json({ error: `Не удалось сформировать аналитику: ${error.message}` }, { status: 500 });
  }
}
