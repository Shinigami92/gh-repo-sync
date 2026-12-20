import { shallowRef } from 'vue';
import { parseJson } from './json';

const API_URL = 'https://api.github.com';
const API_VERSION = '2022-11-28';
const NEXT_LINK_PATTERN = /<([^>]+)>;\s*rel="next"/u;

export class GitHubError extends Error {
  public readonly status: number;

  public constructor(status: number, message: string) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
  }
}

export interface RateLimit {
  readonly limit: number;
  readonly remaining: number;
  readonly reset: Date;
}

/** Rate limit as reported by the most recent API response. */
export const rateLimit = shallowRef<RateLimit | null>(null);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Headers is a mutable DOM type
function trackRateLimit(headers: Headers): void {
  const limit = headers.get('x-ratelimit-limit');
  const remaining = headers.get('x-ratelimit-remaining');
  const reset = headers.get('x-ratelimit-reset');
  if (limit !== null && remaining !== null && reset !== null) {
    rateLimit.value = {
      limit: Number(limit),
      remaining: Number(remaining),
      reset: new Date(Number(reset) * 1000),
    };
  }
}

function messageOf(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    typeof value.message === 'string'
  ) {
    return value.message;
  }
  return null;
}

function describeError(status: number, body: unknown): string {
  const message = messageOf(body);
  if (message === null || message === '') {
    return `HTTP ${status}`;
  }
  const errors: unknown =
    typeof body === 'object' && body !== null && 'errors' in body ? body.errors : undefined;
  const details = Array.isArray(errors)
    ? errors.map((e: unknown) => messageOf(e) ?? JSON.stringify(e)).join('; ')
    : '';
  return details === '' ? message : `${message}: ${details}`;
}

async function rawRequest(
  token: string,
  method: Method,
  pathOrUrl: string,
  body?: unknown,
): Promise<Response> {
  const url = pathOrUrl.startsWith(`${API_URL}/`) ? pathOrUrl : `${API_URL}${pathOrUrl}`;
  const response = await fetch(url, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': API_VERSION,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  trackRateLimit(response.headers);
  if (!response.ok) {
    const errorBody: unknown = await response.json().catch(() => null);
    throw new GitHubError(response.status, describeError(response.status, errorBody));
  }
  return response;
}

/** Send a request and parse the JSON response. */
export async function request<T>(
  token: string,
  method: Method,
  path: string,
  body?: unknown,
): Promise<T> {
  const response = await rawRequest(token, method, path, body);
  return parseJson<T>(await response.text());
}

/** Send a request whose response body is not needed. */
export async function send(
  token: string,
  method: Method,
  path: string,
  body?: unknown,
): Promise<void> {
  await rawRequest(token, method, path, body);
}

function nextLink(header: string | null): string | null {
  for (const part of header?.split(',') ?? []) {
    const next = part.match(NEXT_LINK_PATTERN)?.[1];
    if (next !== undefined) {
      return next;
    }
  }
  return null;
}

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller states the expected shape
async function fetchPage<T>(
  token: string,
  url: string,
): Promise<{ items: ReadonlyArray<T>; next: string | null }> {
  const response = await rawRequest(token, 'GET', url);
  return {
    items: parseJson<T[]>(await response.text()),
    next: nextLink(response.headers.get('link')),
  };
}

export async function paginate<T>(token: string, path: string): Promise<T[]> {
  const items: T[] = [];
  let url: string | null = `${path}${path.includes('?') ? '&' : '?'}per_page=100`;
  while (url !== null) {
    // oxlint-disable-next-line no-await-in-loop -- each page links to the next one
    const page: { items: ReadonlyArray<T>; next: string | null } = await fetchPage<T>(token, url);
    items.push(...page.items);
    url = page.next;
  }
  return items;
}

// ---------------------------------------------------------------------------
// Types (only the fields this app cares about)
// ---------------------------------------------------------------------------

export interface User {
  readonly login: string;
  readonly avatar_url: string;
  readonly html_url: string;
}

export interface Repository {
  readonly full_name: string;
  readonly html_url: string;
  readonly private: boolean;
  readonly visibility?: string;
  readonly archived: boolean;
  readonly default_branch: string;
  readonly owner: { readonly login: string; readonly type: string };
  readonly [key: string]: unknown;
}

export interface WebhookConfig {
  readonly url?: string;
  readonly content_type?: string;
  readonly insecure_ssl?: string | number;
  readonly secret?: string;
}

export interface WebhookInput {
  readonly active: boolean;
  readonly events: ReadonlyArray<string>;
  readonly config: WebhookConfig;
}

export interface Webhook extends WebhookInput {
  readonly id: number;
  readonly name: string;
}

export interface RulesetRule {
  readonly type: string;
  readonly parameters?: Readonly<Record<string, unknown>>;
}

export interface BypassActor {
  readonly actor_id: number | null;
  readonly actor_type: string;
  readonly bypass_mode: string;
}

export interface RulesetInput {
  readonly name: string;
  readonly target?: string;
  readonly enforcement: string;
  readonly conditions?: Readonly<Record<string, unknown>> | null;
  readonly rules?: ReadonlyArray<RulesetRule>;
  readonly bypass_actors?: ReadonlyArray<BypassActor>;
}

export interface Ruleset extends RulesetInput {
  readonly id: number;
  readonly source_type: string;
  readonly source: string;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export function getAuthenticatedUser(token: string): Promise<User> {
  return request<User>(token, 'GET', '/user');
}

export function getRepository(token: string, repo: string): Promise<Repository> {
  return request<Repository>(token, 'GET', `/repos/${repo}`);
}

export function updateRepository(
  token: string,
  repo: string,
  patch: Readonly<Record<string, unknown>>,
): Promise<void> {
  return send(token, 'PATCH', `/repos/${repo}`, patch);
}

export function listWebhooks(token: string, repo: string): Promise<Webhook[]> {
  return paginate<Webhook>(token, `/repos/${repo}/hooks`);
}

export function createWebhook(token: string, repo: string, input: WebhookInput): Promise<void> {
  return send(token, 'POST', `/repos/${repo}/hooks`, { name: 'web', ...input });
}

/**
 * Update a webhook in two steps: `active`/`events` on the hook itself and the
 * config through the dedicated config endpoint, which only touches the fields
 * that are sent. That way an existing secret survives unless a new one is given.
 */
export async function updateWebhook(
  token: string,
  repo: string,
  id: number,
  input: WebhookInput,
): Promise<void> {
  await send(token, 'PATCH', `/repos/${repo}/hooks/${id}`, {
    active: input.active,
    events: input.events,
  });
  await send(token, 'PATCH', `/repos/${repo}/hooks/${id}/config`, input.config);
}

export function deleteWebhook(token: string, repo: string, id: number): Promise<void> {
  return send(token, 'DELETE', `/repos/${repo}/hooks/${id}`);
}

export async function listRulesets(token: string, repo: string): Promise<Ruleset[]> {
  const summaries = await paginate<Ruleset>(token, `/repos/${repo}/rulesets?includes_parents=true`);
  return Promise.all(
    summaries.map((summary) =>
      request<Ruleset>(token, 'GET', `/repos/${repo}/rulesets/${summary.id}`),
    ),
  );
}

export function createRuleset(token: string, repo: string, input: RulesetInput): Promise<void> {
  return send(token, 'POST', `/repos/${repo}/rulesets`, input);
}

export function updateRuleset(
  token: string,
  repo: string,
  id: number,
  input: RulesetInput,
): Promise<void> {
  return send(token, 'PUT', `/repos/${repo}/rulesets/${id}`, input);
}

export function deleteRuleset(token: string, repo: string, id: number): Promise<void> {
  return send(token, 'DELETE', `/repos/${repo}/rulesets/${id}`);
}
