import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { hashPassword, validatePassword } from '../../../../lib/password';
import { createAdminToken, adminCookieOptions } from '../../../../lib/session';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const body = await request.json();
    const setupToken = String(process.env.INITIAL_OWNER_SETUP_TOKEN || '');
    if (process.env.NODE_ENV === 'production' && !setupToken) {
      return NextResponse.json({ error: 'Первоначальная настройка закрыта. Владелец сайта должен задать INITIAL_OWNER_SETUP_TOKEN в серверных переменных окружения.' }, { status: 503 });
    }
    if (setupToken && String(body.setup_token || '') !== setupToken) {
      return NextResponse.json({ error: 'Неверный одноразовый код первоначальной настройки.' }, { status: 403 });
    }
    const username = String(body.username || '').trim().toLowerCase();
    const displayName = String(body.display_name || '').trim();
    const password = String(body.password || '');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) return NextResponse.json({ error: 'Логин: от 3 до 40 символов, латинские буквы, цифры, точка, дефис или подчёркивание.' }, { status: 400 });
    if (displayName.length < 2 || displayName.length > 100) return NextResponse.json({ error: 'Укажите имя длиной от 2 до 100 символов.' }, { status: 400 });
    const passwordError = validatePassword(password);
    if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });

    const supabase = getSupabase();
    const passwordHash = await hashPassword(password);
    const { data: userId, error } = await supabase.rpc('create_initial_admin', {
      p_username: username,
      p_display_name: displayName,
      p_password_hash: passwordHash,
    });
    if (error) {
      if (String(error.message).includes('ADMIN_ALREADY_INITIALIZED')) {
        return NextResponse.json({ error: 'Первоначальная настройка уже выполнена. Войдите под существующей учётной записью.' }, { status: 409 });
      }
      throw error;
    }
    const user = { id: userId, username, display_name: displayName, role: 'owner' };
    const token = await createAdminToken(user);
    const response = NextResponse.json({ ok: true, user });
    const cookie = adminCookieOptions();
    response.cookies.set(cookie.name, token, {
      httpOnly: cookie.httpOnly, secure: cookie.secure, sameSite: cookie.sameSite,
      path: cookie.path, maxAge: cookie.maxAge,
    });
    return response;
  } catch (error) {
    console.error('Admin first setup error:', error.message);
    return NextResponse.json({ error: 'Не удалось создать владельца. Проверьте, что SQL-миграция v3 выполнена в Supabase.' }, { status: 500 });
  }
}
