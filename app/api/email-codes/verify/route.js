import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { enforceRateLimit } from '../../../../lib/security';
import { confirmVerificationCode } from '../../../../lib/email-verification';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const { email, code } = await request.json();
    const normalized = String(email || '').trim().toLowerCase();
    const digits = String(code || '').replace(/\D/g, '');
    if (digits.length !== 6) return NextResponse.json({ error: 'Введите 6-значный код из письма.' }, { status: 400 });
    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 30, 600, 'email-code-verify'))) {
      return NextResponse.json({ error: 'Слишком много попыток. Попробуйте позже.' }, { status: 429 });
    }
    const result = await confirmVerificationCode(supabase, normalized, digits);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Email verify error:', error.message);
    return NextResponse.json({ error: 'Не удалось проверить код. Попробуйте позже.' }, { status: 500 });
  }
}
