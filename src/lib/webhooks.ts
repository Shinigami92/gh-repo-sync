import { canonicalize } from './compare';
import type { Webhook, WebhookInput } from './github';

/** GitHub never returns the secret itself, only this mask when one is set. */
export function hasSecret(hook: Webhook): boolean {
  return hook.config.secret !== undefined && hook.config.secret !== '';
}

export function webhookKey(hook: Webhook): string {
  return hook.config.url ?? `${hook.name}#${hook.id}`;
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

export function webhookInput(hook: Webhook, secret: string): WebhookInput {
  return {
    active: hook.active,
    events: [...hook.events],
    config: {
      url: hook.config.url,
      content_type: hook.config.content_type ?? 'form',
      insecure_ssl: String(hook.config.insecure_ssl ?? '0'),
      ...(secret ? { secret } : {}),
    },
  };
}

/** Group hooks by URL. A repeated URL in the same repository gets a `#n` suffix. */
export function webhooksByKey(hooks: ReadonlyArray<Webhook>): Map<string, Webhook> {
  const result = new Map<string, Webhook>();
  for (const hook of hooks) {
    const base = webhookKey(hook);
    let key = base;
    for (let n = 2; result.has(key); n++) {
      key = `${base} #${n}`;
    }
    result.set(key, hook);
  }
  return result;
}
