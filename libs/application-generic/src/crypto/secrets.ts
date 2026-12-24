import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
// 12 bytes is the IV length GCM is designed for; any other length weakens it.
const IV_BYTES = 12;
const TAG_BYTES = 16;
// Stored with every value so a future key rotation can tell old and new ciphertext apart.
const FORMAT_VERSION = 'v1';

export type SecretKey = Buffer;

export function secretKeyFromBase64(base64: string): SecretKey {
  const key = Buffer.from(base64, 'base64');
  if (key.length !== KEY_BYTES) throw new Error(`Encryption key must be exactly ${KEY_BYTES} bytes`);
  return key;
}

/**
 * Encrypts a token, password or API key. The result is safe to store; it reveals nothing without the key.
 * `context` is authenticated but not stored: the same text must be given to open the value, so a ciphertext copied
 * to another row (another workspace, another provider) is refused. Mailbox secrets are sealed without one.
 */
export function sealSecret(plaintext: string, key: SecretKey, context?: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  if (context !== undefined) cipher.setAAD(Buffer.from(context, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [FORMAT_VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
}

/** Decrypts a value from `sealSecret`. Throws if it was altered, or sealed with a different key or context. */
export function openSecret(sealed: string, key: SecretKey, context?: string): string {
  const [version, iv, tag, ciphertext] = sealed.split('.');
  if (version !== FORMAT_VERSION || !iv || !tag || !ciphertext) throw new Error('Unrecognised sealed secret');

  const tagBytes = Buffer.from(tag, 'base64');
  // Without this check a shortened tag would be accepted, which makes forging a value far easier.
  if (tagBytes.length !== TAG_BYTES) throw new Error('Unrecognised sealed secret');

  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(tagBytes);
  if (context !== undefined) decipher.setAAD(Buffer.from(context, 'utf8'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}
