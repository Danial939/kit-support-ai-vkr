import { NextResponse } from 'next/server';
import { getAdminSession } from '../../../../lib/session';

export async function GET(request) {
  const user = await getAdminSession(request);
  if (!user) return NextResponse.json({ error: 'Требуется вход.' }, { status: 401 });
  return NextResponse.json({ user }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
