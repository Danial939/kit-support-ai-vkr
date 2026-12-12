import { NextResponse } from 'next/server';
import { createAdminToken, adminCookieOptions } from '../../../../lib/session';
import { verifyPassword } from '../../../../lib/password';
import { getSupabase } from '../../../../lib/db';
import { enforceRateLimit } from '../../../../lib/security';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const body = await request.json();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) return NextResponse.json({ error: 'Введите логин и пароль.' }, { status: 400 });
    const supabase = getSupabase();
    if (!(await enforceRateLimit(supabase, request, 12, 600, 'admin-login'))) {
      return NextResponse.json({ error: 'Слишком много попыток входа. Попробуйте через 10 минут.' }, { status: 429 });
    }
    const { data: user, error } = await supabase.from('admin_users')
      .select('id, username, display_name, password_hash, role, is_active, session_version')
      .eq('username', username).maybeSingle();
    if (error) throw error;
    if (!user || !user.is_active || !(await verifyPassword(password, user.password_hash))) {
      return NextResponse.json({ error: 'Неверный логин или пароль.' }, { status: 401 });
    }
    await supabase.from('admin_users').update({ last_login_at: new Date().toISOString() }).eq('id', user.id);
    const publicUser = { id: user.id, username: user.username, display_name: user.display_name, role: user.role, session_version: user.session_version };
    const token = await createAdminToken(publicUser);
    const response = NextResponse.json({ ok: true, user: publicUser });
    const cookie = adminCookieOptions();
    response.cookies.set(cookie.name, token, {
      httpOnly: cookie.httpOnly, secure: cookie.secure, sameSite: cookie.sameSite,
      path: cookie.path, maxAge: cookie.maxAge,
    });
    return response;
  } catch (error) {
    console.error('Admin login error:', error.message);
    return NextResponse.json({ error: 'Не удалось выполнить вход. Проверьте подключение к базе данных и SESSION_SECRET.' }, { status: 500 });
  }
}
