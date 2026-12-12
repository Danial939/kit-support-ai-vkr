import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../../lib/session';
import { getSupabase } from '../../../../../lib/db';
import { hashPassword, validatePassword } from '../../../../../lib/password';

export const runtime = 'nodejs';

export async function PATCH(request, { params }) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  if (session.role !== 'owner') return NextResponse.json({ error: 'Изменять учётные записи может только владелец.' }, { status: 403 });
  try {
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return NextResponse.json({ error: 'Некорректный идентификатор.' }, { status: 400 });
    const body = await request.json();
    const supabase = getSupabase();
    const { data: target, error: targetError } = await supabase.from('admin_users')
      .select('id, role, is_active, session_version').eq('id', id).maybeSingle();
    if (targetError || !target) return NextResponse.json({ error: 'Пользователь не найден.' }, { status: 404 });

    if (body.action === 'reset_password') {
      const newPassword = String(body.new_password || '');
      const passwordError = validatePassword(newPassword);
      if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
      const { error } = await supabase.from('admin_users').update({
        password_hash: await hashPassword(newPassword),
        session_version: Number(target.session_version || 1) + 1,
        updated_at: new Date().toISOString(),
      }).eq('id', id);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Пароль сотрудника обновлён.' });
    }

    if (body.action === 'toggle_active') {
      const nextActive = body.is_active === true;
      if (!nextActive && target.id === session.id) return NextResponse.json({ error: 'Нельзя отключить собственную учётную запись.' }, { status: 400 });
      if (!nextActive && target.role === 'owner' && target.is_active) {
        const { count, error } = await supabase.from('admin_users')
          .select('id', { count: 'exact', head: true }).eq('role', 'owner').eq('is_active', true);
        if (error) throw error;
        if ((count || 0) <= 1) return NextResponse.json({ error: 'Нельзя отключить последнего активного владельца.' }, { status: 400 });
      }
      const { data, error } = await supabase.from('admin_users').update({ is_active: nextActive, updated_at: new Date().toISOString() })
        .eq('id', id).select('id, username, display_name, role, is_active').single();
      if (error) throw error;
      return NextResponse.json({ user: data });
    }
    return NextResponse.json({ error: 'Неизвестное действие.' }, { status: 400 });
  } catch (error) {
    console.error('Admin user update error:', error.message);
    return NextResponse.json({ error: 'Не удалось изменить учётную запись.' }, { status: 500 });
  }
}
