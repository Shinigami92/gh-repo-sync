import { computed, ref, shallowRef } from 'vue';
import type { CipherText, KeyParams } from '../lib/crypto';
import { createKeyParams, decryptJson, deriveKey, encryptJson } from '../lib/crypto';
import { parseJson } from '../lib/json';
import { forgetRememberedKey, loadRememberedKey, saveRememberedKey } from '../lib/keyStore';

const VAULT_STORAGE_KEY = 'gh-repo-sync:vault';
/** Lock the vault after this much time without user interaction. */
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long the vault may stay unlocked across reloads, chosen when unlocking. */
export const REMEMBER_OPTIONS = [
  { label: 'Ask every time', ms: 0 },
  { label: 'Remember for 1 day', ms: DAY_MS },
  { label: 'Remember for 7 days', ms: 7 * DAY_MS },
  { label: 'Remember for 30 days', ms: 30 * DAY_MS },
] as const;
/** Token entry that is used for every owner without a dedicated token. */
export const DEFAULT_OWNER = '*';

interface StoredVault extends KeyParams, CipherText {
  readonly v: 1;
}

export interface TokenEntry {
  /** Lowercase repository owner (user or organization) or {@link DEFAULT_OWNER}. */
  readonly owner: string;
  readonly token: string;
  /** Login of the token's user at the time the token was added. */
  readonly login: string | null;
  /** Declared read-only by the user: only used to compare, never as a sync target. */
  readonly readOnly?: boolean;
  readonly addedAt: string;
}

interface VaultData {
  readonly tokens: ReadonlyArray<TokenEntry>;
}

export type VaultStatus = 'empty' | 'restoring' | 'locked' | 'unlocked';

const hasVault = ref(localStorage.getItem(VAULT_STORAGE_KEY) != null);
const key = shallowRef<CryptoKey | null>(null);
let keyParams: KeyParams | null = null;
const tokens = ref<ReadonlyArray<TokenEntry>>([]);
/** Whether the key is remembered across reloads (then idle auto-lock is off). */
const remembered = ref(false);
const restoring = ref(hasVault.value);

const status = computed<VaultStatus>(() => {
  if (!hasVault.value) {
    return 'empty';
  }
  if (key.value) {
    return 'unlocked';
  }
  return restoring.value ? 'restoring' : 'locked';
});

function requireKey(): CryptoKey {
  if (!key.value) {
    throw new Error('The vault is locked.');
  }
  return key.value;
}

async function persist(): Promise<void> {
  if (!keyParams) {
    throw new Error('The vault is locked.');
  }
  const cipher = await encryptJson(requireKey(), { tokens: tokens.value } satisfies VaultData);
  const stored: StoredVault = { v: 1, ...keyParams, ...cipher };
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(stored));
}

let idleTimer: ReturnType<typeof setTimeout> | undefined;

function lock(): void {
  clearTimeout(idleTimer);
  key.value = null;
  keyParams = null;
  tokens.value = [];
  remembered.value = false;
  void forgetRememberedKey().catch(() => null);
}

function resetIdleTimer(): void {
  clearTimeout(idleTimer);
  if (key.value && !remembered.value) {
    idleTimer = setTimeout(lock, IDLE_TIMEOUT_MS);
  }
}

for (const event of ['pointerdown', 'keydown', 'visibilitychange'] as const) {
  globalThis.addEventListener(event, resetIdleTimer, { passive: true });
}

async function remember(params: KeyParams, rememberMs: number): Promise<void> {
  remembered.value = rememberMs > 0;
  if (remembered.value && key.value) {
    await saveRememberedKey({
      key: key.value,
      salt: params.salt,
      expiresAt: Date.now() + rememberMs,
    }).catch(() => {
      remembered.value = false;
    });
  }
  resetIdleTimer();
}

async function create(passphrase: string, rememberMs: number): Promise<void> {
  const params = createKeyParams();
  keyParams = params;
  key.value = await deriveKey(passphrase, params);
  tokens.value = [];
  await persist();
  hasVault.value = true;
  await remember(params, rememberMs);
}

function readStoredVault(): StoredVault | null {
  const raw = localStorage.getItem(VAULT_STORAGE_KEY);
  if (raw === null) {
    hasVault.value = false;
    return null;
  }
  return parseJson<StoredVault>(raw);
}

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- CryptoKey is a mutable DOM type
function open(candidate: CryptoKey, stored: StoredVault, data: VaultData): void {
  keyParams = { salt: stored.salt, iterations: stored.iterations };
  tokens.value = data.tokens;
  key.value = candidate;
}

async function unlock(passphrase: string, rememberMs: number): Promise<void> {
  const stored = readStoredVault();
  if (stored === null) {
    throw new Error('No vault found.');
  }
  const candidate = await deriveKey(passphrase, stored);
  let data: VaultData;
  try {
    data = await decryptJson<VaultData>(candidate, stored);
  } catch {
    throw new Error('Wrong passphrase.');
  }
  open(candidate, stored, data);
  await remember(stored, rememberMs);
}

/** Unlock with a key remembered from an earlier visit, if there is a valid one. */
async function restore(): Promise<void> {
  try {
    const stored = readStoredVault();
    const saved = stored === null ? null : await loadRememberedKey();
    if (stored === null || saved === null) {
      return;
    }
    if (saved.expiresAt <= Date.now() || saved.salt !== stored.salt) {
      await forgetRememberedKey();
      return;
    }
    open(saved.key, stored, await decryptJson<VaultData>(saved.key, stored));
    remembered.value = true;
  } catch {
    await forgetRememberedKey().catch(() => null);
  } finally {
    restoring.value = false;
  }
}

if (hasVault.value) {
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- must not block app start
  void restore();
}

/** Remove the vault and every other piece of data this app stored. */
function destroy(): void {
  lock();
  for (const storageKey of Object.keys(localStorage)) {
    if (storageKey.startsWith('gh-repo-sync:')) {
      localStorage.removeItem(storageKey);
    }
  }
  hasVault.value = false;
}

async function setToken(entry: Omit<TokenEntry, 'addedAt'>): Promise<void> {
  const owner = entry.owner.trim().toLowerCase() || DEFAULT_OWNER;
  tokens.value = [
    ...tokens.value.filter((t) => t.owner !== owner),
    { ...entry, owner, addedAt: new Date().toISOString() },
  ].toSorted((a, b) => a.owner.localeCompare(b.owner));
  await persist();
}

/** Mark a stored token as read-only (compare only) or writable. */
async function setReadOnly(owner: string, readOnly: boolean): Promise<void> {
  tokens.value = tokens.value.map((t) => (t.owner === owner ? { ...t, readOnly } : t));
  await persist();
}

async function removeToken(owner: string): Promise<void> {
  tokens.value = tokens.value.filter((t) => t.owner !== owner);
  await persist();
}

/** The token entry used for a repository owner: a dedicated one or the default. */
function entryFor(owner: string): TokenEntry | null {
  const lower = owner.toLowerCase();
  return (
    tokens.value.find((t) => t.owner === lower) ??
    tokens.value.find((t) => t.owner === DEFAULT_OWNER) ??
    null
  );
}

/** The token to use for a repository owner: a dedicated one or the default. */
function tokenFor(owner: string): string | null {
  return entryFor(owner)?.token ?? null;
}

/** Whether changes may be written for a repository owner (a token exists and is not read-only). */
function canWrite(owner: string): boolean {
  const entry = entryFor(owner);
  return entry !== null && entry.readOnly !== true;
}

/** Encrypt arbitrary data with the vault key and store it under `storageKey`. */
async function saveEncrypted(storageKey: string, value: unknown): Promise<void> {
  const cipher = await encryptJson(requireKey(), value);
  localStorage.setItem(storageKey, JSON.stringify(cipher));
}

async function loadEncrypted<T>(storageKey: string): Promise<T | null> {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) {
    return null;
  }
  try {
    return await decryptJson<T>(requireKey(), parseJson<CipherText>(raw));
  } catch {
    localStorage.removeItem(storageKey);
    return null;
  }
}

// oxlint-disable-next-line explicit-module-boundary-types, explicit-function-return-type -- inferred composable API
export function useVault() {
  return {
    status,
    tokens,
    remembered,
    create,
    unlock,
    lock,
    destroy,
    setToken,
    removeToken,
    setReadOnly,
    tokenFor,
    canWrite,
    saveEncrypted,
    loadEncrypted,
  };
}
