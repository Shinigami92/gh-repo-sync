import { ref, watch } from 'vue';
import { ownerOf } from '../lib/compare';
import type { Repository, Ruleset, Webhook } from '../lib/github';
import { getRepository, listRulesets, listWebhooks } from '../lib/github';
import { parseJson } from '../lib/json';
import { DEFAULT_OWNER, useVault } from './useVault';

const REPOS_STORAGE_KEY = 'gh-repo-sync:repos';
const REFERENCE_STORAGE_KEY = 'gh-repo-sync:reference';
const CACHE_STORAGE_KEY = 'gh-repo-sync:cache';
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/u;
const GITHUB_URL_PATTERN =
  /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/?#].*)?$/iu;
const REFRESH_CONCURRENCY = 4;

export interface Section<T> {
  readonly data?: T;
  readonly error?: string;
}

export interface RepoSnapshot {
  readonly fetchedAt: string;
  readonly repository: Section<Repository>;
  readonly webhooks: Section<ReadonlyArray<Webhook>>;
  readonly rulesets: Section<ReadonlyArray<Ruleset>>;
}

export type SectionName = 'repository' | 'webhooks' | 'rulesets';

function loadJson<T>(storageKey: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw === null ? fallback : parseJson<T>(raw);
  } catch {
    return fallback;
  }
}

const vault = useVault();

const repos = ref<string[]>(loadJson<string[]>(REPOS_STORAGE_KEY, []));
const reference = ref<string | null>(loadJson<string | null>(REFERENCE_STORAGE_KEY, null));
const snapshots = ref<Record<string, RepoSnapshot>>({});
const loading = ref<Record<string, boolean>>({});

watch(
  repos,
  () => {
    localStorage.setItem(REPOS_STORAGE_KEY, JSON.stringify(repos.value));
  },
  { deep: true },
);
watch(reference, () => {
  localStorage.setItem(REFERENCE_STORAGE_KEY, JSON.stringify(reference.value));
});

// Snapshots can contain sensitive data (webhook URLs often embed credentials),
// so they are cached encrypted with the vault key and dropped from memory on lock.
let saveTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  snapshots,
  () => {
    clearTimeout(saveTimer);
    if (vault.status.value !== 'unlocked') {
      return;
    }
    saveTimer = setTimeout(() => {
      void vault.saveEncrypted(CACHE_STORAGE_KEY, snapshots.value);
    }, 500);
  },
  { deep: true },
);

function normalizeRepo(input: string): string | null {
  const value = input.trim();
  const fromUrl = value.match(GITHUB_URL_PATTERN)?.[1];
  const candidate = fromUrl ?? value;
  return REPO_PATTERN.test(candidate) ? candidate : null;
}

function addRepos(input: string): { added: string[]; invalid: string[] } {
  const added: string[] = [];
  const invalid: string[] = [];
  for (const part of input.split(/[\s,;]+/u).filter(Boolean)) {
    const repo = normalizeRepo(part);
    if (repo === null) {
      invalid.push(part);
    } else if (![...repos.value, ...added].some((r) => r.toLowerCase() === repo.toLowerCase())) {
      added.push(repo);
    }
  }
  repos.value = [...repos.value, ...added];
  reference.value ??= repos.value[0] ?? null;
  return { added, invalid };
}

function removeRepo(repo: string): void {
  repos.value = repos.value.filter((r) => r !== repo);
  const { [repo]: _removed, ...rest } = snapshots.value;
  snapshots.value = rest;
  if (reference.value === repo) {
    reference.value = repos.value[0] ?? null;
  }
}

function moveRepo(repo: string, offset: -1 | 1): void {
  const index = repos.value.indexOf(repo);
  const target = index + offset;
  if (index === -1 || target < 0 || target >= repos.value.length) {
    return;
  }
  const next = [...repos.value];
  [next[index], next[target]] = [next[target] ?? repo, repo];
  repos.value = next;
}

/** Move `repo` to position `index` of the list. */
function placeRepo(repo: string, index: number): void {
  const rest = repos.value.filter((r) => r !== repo);
  if (rest.length === repos.value.length) {
    return;
  }
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, repo);
  repos.value = rest;
}

/** Whether changes may be written to `repo` (its token exists and is not read-only). */
function canWrite(repo: string): boolean {
  return vault.canWrite(ownerOf(repo));
}

/** The token for writing to `repo`; throws if there is none or it is read-only. */
function requireToken(repo: string): string {
  const token = vault.tokenFor(ownerOf(repo));
  if (token === null) {
    throw new Error(`No token configured for "${ownerOf(repo)}".`);
  }
  if (!canWrite(repo)) {
    throw new Error(`The token for "${ownerOf(repo)}" is read-only.`);
  }
  return token;
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

async function load<T>(loader: () => Promise<T>): Promise<Section<T>> {
  try {
    return { data: await loader() };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

/** Fetch some or all sections of one repository and merge them into its snapshot. */
async function refreshRepo(
  repo: string,
  sections: ReadonlyArray<SectionName> = ['repository', 'webhooks', 'rulesets'],
): Promise<void> {
  const token = vault.tokenFor(ownerOf(repo));
  const previous = snapshots.value[repo];
  if (token === null) {
    // Nothing to fetch yet; the repository is shown as "no token" until one is added.
    const { [repo]: _stale, ...rest } = snapshots.value;
    snapshots.value = rest;
    return;
  }
  loading.value = { ...loading.value, [repo]: true };
  try {
    const [repository, webhooks, rulesets] = await Promise.all([
      sections.includes('repository')
        ? load(() => getRepository(token, repo))
        : (previous?.repository ?? {}),
      sections.includes('webhooks')
        ? load(() => listWebhooks(token, repo))
        : (previous?.webhooks ?? {}),
      sections.includes('rulesets')
        ? load(() => listRulesets(token, repo))
        : (previous?.rulesets ?? {}),
    ]);
    if (!repos.value.includes(repo)) {
      return;
    }
    snapshots.value = {
      ...snapshots.value,
      [repo]: { fetchedAt: new Date().toISOString(), repository, webhooks, rulesets },
    };
  } finally {
    loading.value = { ...loading.value, [repo]: false };
  }
}

/** Fetch several repositories with bounded concurrency. */
async function refreshMany(list: ReadonlyArray<string>): Promise<void> {
  const queue = [...list];
  const worker = async (): Promise<void> => {
    for (let repo = queue.shift(); repo !== undefined; repo = queue.shift()) {
      // oxlint-disable-next-line no-await-in-loop -- bounded concurrency through a fixed number of workers
      await refreshRepo(repo);
    }
  };
  await Promise.all(Array.from({ length: REFRESH_CONCURRENCY }, worker));
}

function refreshAll(): Promise<void> {
  return refreshMany(repos.value);
}

/** Re-fetch every repository that uses the token of `owner` (or the default token). */
function refreshForToken(owner: string): Promise<void> {
  const lower = owner.toLowerCase();
  const dedicated = new Set(vault.tokens.value.map((t) => t.owner));
  return refreshMany(
    repos.value.filter((repo) => {
      const repoOwner = ownerOf(repo).toLowerCase();
      return lower === DEFAULT_OWNER ? !dedicated.has(repoOwner) : repoOwner === lower;
    }),
  );
}

watch(
  vault.status,
  async (status) => {
    if (status === 'unlocked') {
      snapshots.value =
        (await vault.loadEncrypted<Record<string, RepoSnapshot>>(CACHE_STORAGE_KEY)) ?? {};
      // Fetch whatever was never fetched (e.g. repositories added while locked out).
      void refreshMany(repos.value.filter((r) => snapshots.value[r] === undefined));
    } else {
      clearTimeout(saveTimer);
      snapshots.value = {};
      loading.value = {};
    }
  },
  { immediate: true },
);

// oxlint-disable-next-line explicit-module-boundary-types, explicit-function-return-type -- inferred composable API
export function useRepos() {
  return {
    repos,
    reference,
    snapshots,
    loading,
    addRepos,
    removeRepo,
    moveRepo,
    placeRepo,
    refreshRepo,
    refreshAll,
    refreshMany,
    refreshForToken,
    requireToken,
    canWrite,
  };
}
