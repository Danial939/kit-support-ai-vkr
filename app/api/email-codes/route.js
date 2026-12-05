import { NextResponse } from 'next/server';
import { getSupabase } from '../../../lib/db';
import { enforceRateLimit } from '../../../lib/security';
import { isWellFormedEmail, checkEmailDeliverable } from '../../../lib/email';
import { issueVerificationCode } from '../../../lib/email-verification';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const { email } = await request.json();
    const normalized = String(email || '').trim().toLowerCase();
    if (!isWellFormedEmail(normalized)) {
      return NextResponse.json({ error: 'Проверьте адрес электронной почты.' }, { status: 400 });
    }
    if ((await checkEmailDeliverable(normalized)) === 'invalid') {
      return NextResponse.json({ error: 'Такой почтовый домен не найден или не принимает письма.' }, { status: 400 });
    }
    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 5, 600, 'email-code'))) {
      return NextResponse.json({ error: 'Слишком много запросов кода. Попробуйте через 10 минут.' }, { status: 429 });
    }
    await issueVerificationCode(supabase, normalized);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Email code error:', error.message);
    return NextResponse.json({ error: error.message.includes('не настроена') || error.message.includes('Не удалось отправить')
      ? error.message : 'Не удалось отправить код. Попробуйте позже.' }, { status: 500 });
  }
}
