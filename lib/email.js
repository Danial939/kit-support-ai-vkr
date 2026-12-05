import { promises as dns } from 'node:dns';

// Правила RFC 5321/5322 в строгом виде: без пробелов, без двойных точек и без точки в начале/конце локальной части.
const LOCAL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_RE = /^(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/;

export function isWellFormedEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return false;
  const at = email.lastIndexOf('@');
  if (at < 1) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || !LOCAL_RE.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL_RE.test(label))) return false;
  return TLD_RE.test(labels[labels.length - 1]);
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve('unknown'), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// 'ok' — домен принимает почту; 'invalid' — домена нет или он не принимает письма;
// 'unknown' — DNS не ответил вовремя. В этом случае не блокируем клиента.
export async function checkEmailDeliverable(email) {
  const domain = String(email).slice(String(email).lastIndexOf('@') + 1);
  const check = (async () => {
    try {
      const mx = await dns.resolveMx(domain);
      if (mx.some((record) => record.exchange && record.exchange !== '.')) return 'ok';
    } catch (error) {
      if (error.code === 'ENOTFOUND') return 'invalid';
      if (error.code !== 'ENODATA') return 'unknown';
    }
    try {
      const addresses = await dns.resolve4(domain);
      return addresses.length ? 'ok' : 'invalid';
    } catch (error) {
      if (error.code === 'ENOTFOUND' || error.code === 'ENODATA') return 'invalid';
      return 'unknown';
    }
  })();
  return withTimeout(check, 3000);
}
