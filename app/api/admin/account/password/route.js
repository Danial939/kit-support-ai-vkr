import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../../lib/session';
import { getSupabase } from '../../../../../lib/db';
import { hashPassword, validatePassword, verifyPassword } from '../../../../../lib/password';

export const runtime = 'nodejs';

export async function PATCH(request) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  try {
    const body = await request.json();
    const currentPassword = String(body.current_password || '');
    const newPassword = String(body.new_password || '');
    const { data: user, error } = await getSupabase().from('admin_users')
      .select('password_hash, session_version').eq('id', session.id).single();
    if (error || !user) return NextResponse.json({ error: 'Учётная запись не найдена.' }, { status: 404 });
    if (!(await verifyPassword(currentPassword, user.password_hash))) {
      return NextResponse.json({ error: 'Текущий пароль указан неверно.' }, { status: 400 });
    }
    const passwordError = validatePassword(newPassword);
    if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
    if (currentPassword === newPassword) return NextResponse.json({ error: 'Новый пароль должен отличаться от текущего.' }, { status: 400 });
    const newHash = await hashPassword(newPassword);
    const { error: updateError } = await getSupabase().from('admin_users')
      .update({ password_hash: newHash, session_version: Number(user.session_version || 1) + 1, updated_at: new Date().toISOString() }).eq('id', session.id);
    if (updateError) throw updateError;
    return NextResponse.json({ ok: true, message: 'Пароль изменён. Следующий вход используйте с новым паролем.' });
  } catch (error) {
    console.error('Password change error:', error.message);
    return NextResponse.json({ error: 'Не удалось изменить пароль.' }, { status: 500 });
  }
}
