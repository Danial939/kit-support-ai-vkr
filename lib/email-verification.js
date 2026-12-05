import { createHash, randomInt } from 'node:crypto';

const CODE_TTL_MS = 10 * 60 * 1000;      // код действует 10 минут
const MAX_ATTEMPTS = 5;                  // после 5 неверных попыток нужен новый код
const VERIFIED_TTL_MS = 30 * 60 * 1000;  // подтверждённая почта годна 30 минут на одно обращение

function hashCode(email, code) {
  return createHash('sha256').update(`${process.env.RATE_LIMIT_SALT || ''}:${email}:${code}`).digest('hex');
}

// Отправка письма через Resend. Нужны переменные RESEND_API_KEY и MAIL_FROM.
export async function sendVerificationMail(to, code) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) throw new Error('Отправка писем не настроена. Сообщите администратору.');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Код подтверждения почты — Студия КИТ',
      text: `Ваш код подтверждения: ${code}\n\nКод действует 10 минут. Если вы не создавали обращение, просто проигнорируйте это письмо.`,
    }),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => '');
    console.error('Mail send error:', response.status, details.slice(0, 300));
    throw new Error('Не удалось отправить код на почту. Попробуйте ещё раз позже.');
  }
}

export async function issueVerificationCode(supabase, email) {
  const code = String(randomInt(100000, 1000000));
  const { error } = await supabase.from('email_verifications').insert({
    email,
    code_hash: hashCode(email, code),
    expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
  });
  if (error) throw new Error(error.message);
  await sendVerificationMail(email, code);
}

export async function confirmVerificationCode(supabase, email, code) {
  const nowIso = new Date().toISOString();
  const { data: row, error } = await supabase.from('email_verifications')
    .select('id, code_hash, attempts')
    .eq('email', email).is('used_at', null).is('verified_at', null)
    .gt('expires_at', nowIso).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return { ok: false, error: 'Код не найден или истёк. Запросите новый код.' };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, error: 'Слишком много неверных попыток. Запросите новый код.' };
  if (row.code_hash !== hashCode(email, code)) {
    await supabase.from('email_verifications').update({ attempts: row.attempts + 1 }).eq('id', row.id);
    return { ok: false, error: 'Неверный код. Проверьте письмо и попробуйте ещё раз.' };
  }
  const { error: updateError } = await supabase.from('email_verifications').update({ verified_at: nowIso }).eq('id', row.id);
  if (updateError) throw new Error(updateError.message);
  return { ok: true };
}

// Одноразово «списывает» подтверждение при создании обращения.
export async function consumeVerifiedEmail(supabase, email) {
  const since = new Date(Date.now() - VERIFIED_TTL_MS).toISOString();
  const { data: row, error } = await supabase.from('email_verifications')
    .select('id').eq('email', email).is('used_at', null)
    .gt('verified_at', since).order('verified_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return false;
  const { error: updateError } = await supabase.from('email_verifications')
    .update({ used_at: new Date().toISOString() }).eq('id', row.id);
  if (updateError) throw new Error(updateError.message);
  return true;
}
