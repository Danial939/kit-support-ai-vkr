// Сроки исполнения заявок по приоритету (в часах от момента создания заявки).
// Значения — настраиваемые по умолчанию; меняются здесь и применяются к новым заявкам.
export const SLA_HOURS = {
  'Критический': 4,
  'Высокий': 24,
  'Средний': 72,
  'Низкий': 120,
};
export const DEFAULT_SLA_PRIORITY = 'Средний';
export const OPEN_STATUSES = ['new', 'accepted', 'in_progress', 'waiting_client'];

export function computeDueAt(priority, from = new Date()) {
  const hours = SLA_HOURS[priority] ?? SLA_HOURS[DEFAULT_SLA_PRIORITY];
  return new Date(from.getTime() + hours * 3600 * 1000).toISOString();
}

export function isOverdue(ticket, now = new Date()) {
  return Boolean(ticket?.due_at) && OPEN_STATUSES.includes(ticket.status) && new Date(ticket.due_at).getTime() < now.getTime();
}
