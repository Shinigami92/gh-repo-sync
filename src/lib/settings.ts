import { getPath, withPath } from './compare';
import type { Repository } from './github';

export interface SettingDefinition {
  /** Dot separated path in the repository API response. */
  readonly path: string;
  readonly label: string;
  readonly section: string;
  /** Shown for information only, never synced. */
  readonly readonly?: boolean;
  /** Paths the API only accepts together with this one. */
  readonly sendWith?: ReadonlyArray<string>;
}

export const SETTINGS: ReadonlyArray<SettingDefinition> = [
  { section: 'General', path: 'visibility', label: 'Visibility', readonly: true },
  { section: 'General', path: 'default_branch', label: 'Default branch', readonly: true },
  { section: 'General', path: 'archived', label: 'Archived', readonly: true },
  { section: 'General', path: 'is_template', label: 'Template repository' },
  {
    section: 'General',
    path: 'web_commit_signoff_required',
    label: 'Require sign-off on web-based commits',
  },

  { section: 'Features', path: 'has_issues', label: 'Issues' },
  { section: 'Features', path: 'has_projects', label: 'Projects' },
  { section: 'Features', path: 'has_wiki', label: 'Wiki' },
  { section: 'Features', path: 'has_discussions', label: 'Discussions' },

  { section: 'Pull requests', path: 'allow_merge_commit', label: 'Allow merge commits' },
  {
    section: 'Pull requests',
    path: 'merge_commit_title',
    label: 'Merge commit title',
    sendWith: ['merge_commit_message'],
  },
  {
    section: 'Pull requests',
    path: 'merge_commit_message',
    label: 'Merge commit message',
    sendWith: ['merge_commit_title'],
  },
  { section: 'Pull requests', path: 'allow_squash_merge', label: 'Allow squash merging' },
  {
    section: 'Pull requests',
    path: 'squash_merge_commit_title',
    label: 'Squash commit title',
    sendWith: ['squash_merge_commit_message'],
  },
  {
    section: 'Pull requests',
    path: 'squash_merge_commit_message',
    label: 'Squash commit message',
    sendWith: ['squash_merge_commit_title'],
  },
  { section: 'Pull requests', path: 'allow_rebase_merge', label: 'Allow rebase merging' },
  {
    section: 'Pull requests',
    path: 'allow_update_branch',
    label: 'Always suggest updating PR branches',
  },
  { section: 'Pull requests', path: 'allow_auto_merge', label: 'Allow auto-merge' },
  {
    section: 'Pull requests',
    path: 'delete_branch_on_merge',
    label: 'Automatically delete head branches',
  },

  {
    section: 'Security',
    path: 'security_and_analysis.secret_scanning.status',
    label: 'Secret scanning',
  },
  {
    section: 'Security',
    path: 'security_and_analysis.secret_scanning_push_protection.status',
    label: 'Secret scanning push protection',
  },
  {
    section: 'Security',
    path: 'security_and_analysis.dependabot_security_updates.status',
    label: 'Dependabot security updates',
  },
];

export const SYNCABLE_SETTINGS: ReadonlyArray<SettingDefinition> = SETTINGS.filter(
  (s) => s.readonly !== true,
);

export function pickSettings(repo: Repository): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const setting of SYNCABLE_SETTINGS) {
    result[setting.path] = getPath(repo, setting.path);
  }
  return result;
}

/**
 * Build a PATCH body for `/repos/{owner}/{repo}` that copies the given setting
 * paths (plus the paths they must be sent with) from the source repository.
 */
export function buildSettingsPatch(
  source: Repository,
  paths: ReadonlyArray<string>,
): Record<string, unknown> {
  const all = new Set<string>();
  for (const path of paths) {
    all.add(path);
    for (const extra of SETTINGS.find((s) => s.path === path)?.sendWith ?? []) {
      all.add(extra);
    }
  }
  let patch: Record<string, unknown> = {};
  for (const path of all) {
    const value = getPath(source, path);
    if (value !== undefined) {
      patch = withPath(patch, path, value);
    }
  }
  return patch;
}
