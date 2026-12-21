import { ownerOf } from './compare';

export function maskToken(token: string): string {
  return token.length <= 12 ? '••••' : `${token.slice(0, 11)}…${token.slice(-4)}`;
}

// Keys as documented for pre-filling fine-grained tokens via URL parameters.
const PERMISSIONS = {
  administration: 'write',
  repository_hooks: 'write',
  metadata: 'read',
} as const;

const READ_ONLY_PERMISSIONS = {
  administration: 'read',
  repository_hooks: 'read',
  metadata: 'read',
} as const;

export const REQUIRED_PERMISSIONS: ReadonlyArray<{
  readonly name: string;
  readonly access: string;
  readonly reason: string;
}> = [
  {
    name: 'Administration',
    access: 'Read and write',
    reason: 'repository settings and rulesets',
  },
  { name: 'Webhooks', access: 'Read and write', reason: 'repository webhooks' },
  { name: 'Metadata', access: 'Read-only', reason: 'always required' },
];

/**
 * Link to GitHub's "new fine-grained token" page, pre-filled where GitHub
 * supports it. A read-only token can compare but GitHub rejects every change.
 */
export function newTokenUrl(owner = '', readOnly = false): string {
  const suffix = [owner, readOnly ? 'read-only' : ''].filter((part) => part !== '').join(', ');
  const params = new URLSearchParams({
    name: suffix === '' ? 'gh-repo-sync' : `gh-repo-sync (${suffix})`,
    description: readOnly
      ? 'Compare repository settings, webhooks and rulesets with gh-repo-sync (read-only)'
      : 'Compare and sync repository settings, webhooks and rulesets with gh-repo-sync',
    expires_in: '90',
    ...(readOnly ? READ_ONLY_PERMISSIONS : PERMISSIONS),
  });
  if (owner !== '') {
    params.set('target_name', owner);
  }
  return `https://github.com/settings/personal-access-tokens/new?${params.toString()}`;
}

/**
 * Scopes of a classic token. Needed for organizations where the user is only
 * an outside collaborator: fine-grained tokens can only target the user and
 * organizations they are a member of.
 */
export const CLASSIC_SCOPES = ['repo', 'admin:repo_hook'] as const;

/** Link to GitHub's "new classic token" page with the needed scopes pre-selected. */
export function newClassicTokenUrl(owner = ''): string {
  const description = owner === '' ? 'gh-repo-sync' : `gh-repo-sync (${owner})`;
  // Commas must stay literal for GitHub to pre-select every scope.
  return `https://github.com/settings/tokens/new?scopes=${CLASSIC_SCOPES.join(',')}&description=${encodeURIComponent(description)}`;
}

export function ownersOf(repos: ReadonlyArray<string>): string[] {
  return [...new Set(repos.map((r) => ownerOf(r)))].toSorted((a, b) => a.localeCompare(b));
}
