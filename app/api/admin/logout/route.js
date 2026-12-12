import { NextResponse } from 'next/server';
import { adminCookieOptions } from '../../../../lib/session';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  const options = adminCookieOptions();
  response.cookies.set(options.name, '', {
    httpOnly: options.httpOnly,
    secure: options.secure,
    sameSite: options.sameSite,
    path: options.path,
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
