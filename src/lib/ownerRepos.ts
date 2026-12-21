import { GitHubError, paginate } from './github';

/** Summary of a repository as returned by the repository list endpoints. */
export interface RepositorySummary {
  readonly full_name: string;
  readonly description: string | null;
  readonly archived: boolean;
  readonly fork: boolean;
  readonly private: boolean;
  readonly pushed_at: string | null;
}

/**
 * Repositories of a user or organization that the token can see. For the
 * token's own user this includes private repositories.
 */
export async function listOwnerRepositories(
  token: string,
  owner: string,
  ownLogin: string | null,
): Promise<RepositorySummary[]> {
  if (ownLogin !== null && ownLogin.toLowerCase() === owner.toLowerCase()) {
    return paginate<RepositorySummary>(token, '/user/repos?affiliation=owner&sort=full_name');
  }
  try {
    return await paginate<RepositorySummary>(token, `/orgs/${owner}/repos?type=all&sort=full_name`);
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) {
      return paginate<RepositorySummary>(token, `/users/${owner}/repos?type=owner&sort=full_name`);
    }
    throw error;
  }
}
