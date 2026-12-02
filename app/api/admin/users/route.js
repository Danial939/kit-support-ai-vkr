import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../lib/session';
import { getSupabase } from '../../../../lib/db';
import { hashPassword, validatePassword } from '../../../../lib/password';

export const runtime = 'nodejs';

export async function GET(request) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  if (session.role !== 'owner') return NextResponse.json({ error: 'Управлять учётными записями может только владелец.' }, { status: 403 });
  try {
    const { data, error } = await getSupabase().from('admin_users')
      .select('id, username, display_name, role, is_active, last_login_at, created_at')
      .order('created_at', { ascending: true });
    if (error) throw error;
    return NextResponse.json({ users: data || [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Admin users list error:', error.message);
    return NextResponse.json({ error: 'Не удалось загрузить список сотрудников.' }, { status: 500 });
  }
}

export async function POST(request) {
  const session = await getAdminSession(request);
  if (!session) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  if (session.role !== 'owner') return NextResponse.json({ error: 'Создавать учётные записи может только владелец.' }, { status: 403 });
  try {
    const body = await request.json();
    const username = String(body.username || '').trim().toLowerCase();
    const displayName = String(body.display_name || '').trim();
    const password = String(body.password || '');
    const role = ['admin', 'agent'].includes(body.role) ? body.role : 'agent';
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) return NextResponse.json({ error: 'Логин: от 3 до 40 символов, латинские буквы, цифры, точка, дефис или подчёркивание.' }, { status: 400 });
    if (displayName.length < 2 || displayName.length > 100) return NextResponse.json({ error: 'Укажите имя от 2 до 100 символов.' }, { status: 400 });
    const passwordError = validatePassword(password);
    if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
    const passwordHash = await hashPassword(password);
    const { data, error } = await getSupabase().from('admin_users').insert({
      username, display_name: displayName, password_hash: passwordHash, role, is_active: true, created_by: session.id,
    }).select('id, username, display_name, role, is_active, created_at').single();
    if (error) {
      if (error.code === '23505') return NextResponse.json({ error: 'Такой логин уже занят.' }, { status: 409 });
      throw error;
    }
    return NextResponse.json({ user: data }, { status: 201 });
  } catch (error) {
    console.error('Admin user create error:', error.message);
    return NextResponse.json({ error: 'Не удалось создать учётную запись.' }, { status: 500 });
  }
}
