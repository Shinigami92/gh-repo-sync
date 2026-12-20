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

/** Link to GitHub's "new fine-grained token" page, pre-filled where GitHub supports it. */
export function newTokenUrl(owner = ''): string {
  const params = new URLSearchParams({
    name: owner === '' ? 'gh-repo-sync' : `gh-repo-sync (${owner})`,
    description: 'Compare and sync repository settings, webhooks and rulesets with gh-repo-sync',
    expires_in: '90',
    ...PERMISSIONS,
  });
  if (owner !== '') {
    params.set('target_name', owner);
  }
  return `https://github.com/settings/personal-access-tokens/new?${params.toString()}`;
}

export function ownersOf(repos: ReadonlyArray<string>): string[] {
  return [...new Set(repos.map((r) => ownerOf(r)))].toSorted((a, b) => a.localeCompare(b));
}
