/**
 * Persists the vault key in IndexedDB so the vault can be unlocked again after
 * a reload. IndexedDB can store a `CryptoKey` as is: it stays non-extractable,
 * so page code can use it to decrypt but can never read the raw key bytes.
 */

/* oxlint-disable typescript/prefer-readonly-parameter-types -- CryptoKey and IndexedDB types are mutable DOM types */

const DB_NAME = 'gh-repo-sync';
const STORE_NAME = 'keys';
const VAULT_KEY_ID = 'vault';

export interface RememberedKey {
  readonly key: CryptoKey;
  /** Salt of the vault the key belongs to, to detect a replaced vault. */
  readonly salt: string;
  /** Epoch milliseconds after which the key is discarded. */
  readonly expiresAt: number;
}

function promisify<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => {
      resolve(request.result);
    });
    request.addEventListener('error', () => {
      reject(request.error ?? new Error('IndexedDB request failed.'));
    });
  });
}

async function openStore(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const request = indexedDB.open(DB_NAME, 1);
  request.addEventListener('upgradeneeded', () => {
    request.result.createObjectStore(STORE_NAME);
  });
  const db = await promisify(request);
  return db.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
}

export async function saveRememberedKey(value: RememberedKey): Promise<void> {
  const store = await openStore('readwrite');
  await promisify(store.put(value, VAULT_KEY_ID));
}

export async function loadRememberedKey(): Promise<RememberedKey | null> {
  const store = await openStore('readonly');
  const value: unknown = await promisify(store.get(VAULT_KEY_ID));
  if (
    typeof value === 'object' &&
    value !== null &&
    'key' in value &&
    value.key instanceof CryptoKey &&
    'salt' in value &&
    typeof value.salt === 'string' &&
    'expiresAt' in value &&
    typeof value.expiresAt === 'number'
  ) {
    return { key: value.key, salt: value.salt, expiresAt: value.expiresAt };
  }
  return null;
}

export async function forgetRememberedKey(): Promise<void> {
  const store = await openStore('readwrite');
  await promisify(store.delete(VAULT_KEY_ID));
}
