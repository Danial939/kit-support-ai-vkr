import { createHash } from 'node:crypto';

export function getClientIp(request) {
  const forwarded = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || 'local-development';
  return forwarded.split(',')[0].trim().slice(0, 100);
}

export function hashRateLimitIp(request) {
  const salt = process.env.RATE_LIMIT_SALT || process.env.SESSION_SECRET || '';
  if (salt.length < 32) throw new Error('На сервере не настроен RATE_LIMIT_SALT.');
  return createHash('sha256').update(`${salt}:${getClientIp(request)}`).digest('hex');
}

export async function enforceRateLimit(supabase, request, limit, windowSeconds = 600) {
  const ipHash = hashRateLimitIp(request);
  const { data, error } = await supabase.rpc('allow_ticket_request', {
    p_ip_hash: ipHash,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new Error(`Не удалось проверить ограничение запросов: ${error.message}`);
  return Boolean(data);
}
