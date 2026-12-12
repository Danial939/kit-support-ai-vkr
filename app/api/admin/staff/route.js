import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';
import { isAdminRequest } from '../../../../lib/session';

export const runtime = 'nodejs';

// Активные сотрудники для выбора исполнителя. Пароли и служебные поля не возвращаются.
export async function GET(request) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Требуется вход сотрудника.' }, { status: 401 });
  try {
    const { data, error } = await getSupabase().from('admin_users')
      .select('id, display_name, role').eq('is_active', true).order('display_name', { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({ staff: data || [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    console.error('Staff list error:', error.message);
    return NextResponse.json({ error: 'Не удалось загрузить список сотрудников.' }, { status: 500 });
  }
}
