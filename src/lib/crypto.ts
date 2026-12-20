/**
 * Passphrase based encryption built on the Web Crypto API.
 *
 * The passphrase is stretched with PBKDF2-SHA256 into a non-extractable
 * AES-GCM-256 key. The key only ever lives in memory; localStorage only sees
 * the salt, the IV and the ciphertext.
 */

/* oxlint-disable typescript/prefer-readonly-parameter-types -- CryptoKey and typed arrays are mutable DOM types */

export const PBKDF2_ITERATIONS = 600_000;

export interface CipherText {
  /** Base64 encoded 96 bit AES-GCM initialization vector. */
  readonly iv: string;
  /** Base64 encoded ciphertext (including the GCM auth tag). */
  readonly data: string;
}

export interface KeyParams {
  /** Base64 encoded 128 bit salt. */
  readonly salt: string;
  readonly iterations: number;
}

import { parseJson } from './json';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.codePointAt(i) ?? 0;
  }
  return bytes;
}

export function createKeyParams(): KeyParams {
  return {
    salt: toBase64(crypto.getRandomValues(new Uint8Array(16))),
    iterations: PBKDF2_ITERATIONS,
  };
}

export async function deriveKey(
  passphrase: string,
  params: Readonly<KeyParams>,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: fromBase64(params.salt),
      iterations: params.iterations,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptJson(key: CryptoKey, value: unknown): Promise<CipherText> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

/**
 * Decrypt a value produced by {@link encryptJson}.
 *
 * @throws {DOMException} `OperationError` when the key is wrong or the data was tampered with.
 */
export async function decryptJson<T>(key: CryptoKey, cipher: Readonly<CipherText>): Promise<T> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(cipher.iv) },
    key,
    fromBase64(cipher.data),
  );
  return parseJson<T>(decoder.decode(plain));
}
