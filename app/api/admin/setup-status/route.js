import { NextResponse } from 'next/server';
import { getSupabase } from '../../../../lib/db';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const { count, error } = await getSupabase().from('admin_users').select('id', { count: 'exact', head: true });
    if (error) throw error;
    const setupRequired = (count || 0) === 0;
    const setupTokenRequired = process.env.NODE_ENV === 'production' || Boolean(process.env.INITIAL_OWNER_SETUP_TOKEN);
    const setupAllowed = process.env.NODE_ENV !== 'production' || Boolean(process.env.INITIAL_OWNER_SETUP_TOKEN);
    return NextResponse.json({ setupRequired, setupTokenRequired, setupAllowed });
  } catch (error) {
    console.error('Admin setup status error:', error.message);
    return NextResponse.json({
      configured: false,
      error: 'Таблица пользователей админки ещё не создана. Выполните в Supabase файл supabase/migrate_v3_workflow.sql.',
    }, { status: 503 });
  }
}
