import { createHash } from 'node:crypto';

export function getClientIp(request) {
  const forwarded = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || 'local-development';
  return forwarded.split(',')[0].trim().slice(0, 100);
}

// Счётчик привязывается к IP и к действию (scope), чтобы сообщения в чате
// не расходовали лимит подтверждения заявки или входа в админку.
export function hashRateLimitIp(request, scope = 'default') {
  const salt = process.env.RATE_LIMIT_SALT || process.env.SESSION_SECRET || '';
  if (salt.length < 32) throw new Error('На сервере не настроен RATE_LIMIT_SALT.');
  return createHash('sha256').update(`${salt}:${scope}:${getClientIp(request)}`).digest('hex');
}

export async function enforceRateLimit(supabase, request, limit, windowSeconds = 600, scope = 'default') {
  const ipHash = hashRateLimitIp(request, scope);
  const { data, error } = await supabase.rpc('allow_ticket_request', {
    p_ip_hash: ipHash,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new Error(`Не удалось проверить ограничение запросов: ${error.message}`);
  return Boolean(data);
}
