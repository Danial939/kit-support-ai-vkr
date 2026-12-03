import { SignJWT, jwtVerify } from 'jose';
import { getSupabase } from './db';

const COOKIE_NAME = 'kit_admin_session';

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error('SESSION_SECRET должен содержать не менее 32 символов.');
  }
  return new TextEncoder().encode(value);
}

export async function createAdminToken(user) {
  return new SignJWT({ role: user.role, display_name: user.display_name, sv: user.session_version || 1 })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setIssuer('kit-support-ai')
    .setAudience('kit-admin')
    .setExpirationTime('8h')
    .sign(secret());
}

export async function getAdminSession(request) {
  try {
    const token = request.cookies.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, secret(), {
      issuer: 'kit-support-ai',
      audience: 'kit-admin',
    });
    if (!payload.sub) return null;
    // Re-check the account on every server request so a disabled account loses access immediately.
    const { data: user, error } = await getSupabase()
      .from('admin_users')
      .select('id, username, display_name, role, is_active, session_version')
      .eq('id', payload.sub)
      .eq('is_active', true)
      .maybeSingle();
    if (error || !user || Number(payload.sv || 1) !== Number(user.session_version || 1)) return null;
    return user;
  } catch {
    return null;
  }
}

export async function isAdminRequest(request) {
  return Boolean(await getAdminSession(request));
}

export async function isOwnerRequest(request) {
  const user = await getAdminSession(request);
  return user?.role === 'owner';
}

export function adminCookieOptions() {
  return {
    name: COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 60 * 8,
  };
}
