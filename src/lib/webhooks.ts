import { canonicalize } from './compare';
import type { Webhook, WebhookInput } from './github';

const OWNER_PLACEHOLDER = '{owner}';
const REPO_PLACEHOLDER = '{repo}';
/** Path segments that look like credentials: long and mixing letters and digits. */
const SECRET_SEGMENT_PATTERN = /^(?=.*[a-z])(?=.*\d)[\w-]{16,}$/iu;
const SECRET_QUERY_KEYS = new Set(['token', 'key', 'secret', 'sig', 'signature', 'code', 'auth']);

/** GitHub never returns the secret itself, only this mask when one is set. */
export function hasSecret(hook: Webhook): boolean {
  return hook.config.secret !== undefined && hook.config.secret !== '';
}

function splitRepo(repo: string): { owner: string; name: string } {
  const [owner = '', name = ''] = repo.split('/');
  return { owner, name };
}

function mapPath(url: string, map: (segment: string) => string): string {
  try {
    const parsed = new URL(url);
    parsed.pathname = parsed.pathname
      .split('/')
      .map((segment) => map(segment))
      .join('/');
    // URL encodes `{` and `}`; keep the placeholders readable.
    return parsed
      .toString()
      .replaceAll('%7Bowner%7D', OWNER_PLACEHOLDER)
      .replaceAll('%7Brepo%7D', REPO_PLACEHOLDER);
  } catch {
    return url;
  }
}

/**
 * Turn repository specific webhook URLs into a template, e.g.
 * `https://cla-assistant.io/github/webhook/lodestorm` → `…/webhook/{repo}`,
 * so the same kind of webhook matches across repositories.
 */
export function urlTemplate(url: string, repo: string): string {
  const { owner, name } = splitRepo(repo);
  return mapPath(url, (segment) => {
    const lower = segment.toLowerCase();
    if (lower === name.toLowerCase()) {
      return REPO_PLACEHOLDER;
    }
    return lower === owner.toLowerCase() ? OWNER_PLACEHOLDER : segment;
  });
}

/** Fill a template from {@link urlTemplate} for a repository. */
export function fillUrlTemplate(template: string, repo: string): string {
  const { owner, name } = splitRepo(repo);
  return template.replaceAll(OWNER_PLACEHOLDER, owner).replaceAll(REPO_PLACEHOLDER, name);
}

/** Hide credentials that are often embedded in webhook URLs (e.g. Discord or Slack tokens). */
export function maskUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname
      .split('/')
      .map((segment) =>
        SECRET_SEGMENT_PATTERN.test(segment) ? `${segment.slice(0, 3)}•••` : segment,
      );
    for (const key of parsed.searchParams.keys()) {
      if (SECRET_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, '•••');
      }
    }
    const search = parsed.searchParams.toString();
    return `${parsed.host}${segments.join('/')}${search === '' ? '' : `?${decodeURIComponent(search)}`}`
      .replaceAll('%7Bowner%7D', OWNER_PLACEHOLDER)
      .replaceAll('%7Brepo%7D', REPO_PLACEHOLDER);
  } catch {
    return url;
  }
}

export function webhookComparable(hook: Webhook): unknown {
  return canonicalize({
    active: hook.active,
    events: hook.events,
    content_type: hook.config.content_type ?? 'form',
    insecure_ssl: String(hook.config.insecure_ssl ?? '0'),
    has_secret: hasSecret(hook),
  });
}

/**
 * The webhook to write to `targetRepo`, copied from `source` (a hook of
 * `sourceRepo`). Repository specific URLs are rewritten for the target.
 */
export function webhookInput(
  source: Webhook,
  sourceRepo: string,
  targetRepo: string,
  secret: string,
): WebhookInput {
  const url =
    source.config.url === undefined
      ? undefined
      : fillUrlTemplate(urlTemplate(source.config.url, sourceRepo), targetRepo);
  return {
    active: source.active,
    events: [...source.events],
    config: {
      url,
      content_type: source.config.content_type ?? 'form',
      insecure_ssl: String(source.config.insecure_ssl ?? '0'),
      ...(secret === '' ? {} : { secret }),
    },
  };
}

/**
 * Group the hooks of `repo` by URL template. A repeated URL in the same
 * repository gets a `#n` suffix.
 */
export function webhooksByKey(hooks: ReadonlyArray<Webhook>, repo: string): Map<string, Webhook> {
  const result = new Map<string, Webhook>();
  for (const hook of hooks) {
    const base =
      hook.config.url === undefined
        ? `${hook.name}#${hook.id}`
        : urlTemplate(hook.config.url, repo);
    let key = base;
    for (let n = 2; result.has(key); n++) {
      key = `${base} #${n}`;
    }
    result.set(key, hook);
  }
  return result;
}
