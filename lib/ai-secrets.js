import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

function encryptionKey() {
  const sessionSecret = String(process.env.SESSION_SECRET || '');
  if (sessionSecret.length < 32) throw new Error('Для шифрования API-ключа задайте SESSION_SECRET длиной не менее 32 символов.');
  return Buffer.from(hkdfSync(
    'sha256',
    Buffer.from(sessionSecret, 'utf8'),
    Buffer.from('kit-support-ai-v4', 'utf8'),
    Buffer.from('provider-api-key-encryption', 'utf8'),
    32,
  ));
}

export function encryptAIKey(value) {
  const plain = String(value || '').trim();
  if (!plain) throw new Error('API-ключ пустой.');
  if (plain.length > 500) throw new Error('API-ключ превышает допустимую длину.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    api_key_encrypted: encrypted.toString('base64'),
    api_key_iv: iv.toString('base64'),
    api_key_auth_tag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptAIKey(encrypted, iv, authTag) {
  if (!encrypted || !iv || !authTag) return '';
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(authTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
