<script setup lang="ts">
import { useMatrix } from '../composables/useMatrix';
import { useRepos } from '../composables/useRepos';
import type { Webhook } from '../lib/github';
import { createWebhook, deleteWebhook, updateWebhook } from '../lib/github';
import type { ApplyContext } from '../lib/matrix';
import { hasSecret, webhookComparable, webhookInput, webhooksByKey } from '../lib/webhooks';
import ItemMatrix from './ItemMatrix.vue';
import SyncDialog from './SyncDialog.vue';

const { repos, reference, requireToken } = useRepos();

const { rows, loadedRepos, dialog, dialogRow, open, refreshChanged } = useMatrix<Webhook>(
  'webhooks',
  (snapshot) =>
    snapshot.webhooks.data === undefined ? null : webhooksByKey(snapshot.webhooks.data),
  webhookComparable,
);

function splitUrl(url: string): { host: string; rest: string } {
  try {
    const parsed = new URL(url);
    return { host: parsed.host, rest: `${parsed.pathname}${parsed.search}` };
  } catch {
    return { host: url, rest: '' };
  }
}

async function apply({ source, targetRepo, target, secret }: ApplyContext<Webhook>): Promise<void> {
  const token = requireToken(targetRepo);
  const input = webhookInput(source, secret);
  await (target
    ? updateWebhook(token, targetRepo, target.id, input)
    : createWebhook(token, targetRepo, input));
}

async function remove(repo: string, hook: Webhook): Promise<void> {
  await deleteWebhook(requireToken(repo), repo, hook.id);
}

function warnings(source: Webhook): string[] {
  return hasSecret(source)
    ? ['The source uses a secret. GitHub never reveals it, so enter it below if needed.']
    : [];
}
</script>

<template>
  <div class="space-y-4">
    <p class="muted text-sm">
      Webhooks are matched by their payload URL. Secrets can not be read from GitHub, so only
      whether a secret is set is compared.
    </p>
    <ItemMatrix :repos="repos" :reference="reference" :rows="rows" @open="open">
      <template #label="{ row }">
        <div class="truncate font-mono text-xs" :title="row.key">
          <span class="font-semibold">{{ splitUrl(row.key).host }}</span>
          <span class="muted">{{ splitUrl(row.key).rest }}</span>
        </div>
      </template>
    </ItemMatrix>

    <SyncDialog
      v-if="dialog"
      :title="dialog.key"
      :repos="loadedRepos"
      :values="dialogRow?.values ?? {}"
      :initial-source="dialog.initialSource"
      :initial-targets="dialog.initialTargets"
      :comparable="webhookComparable"
      :warnings="warnings"
      :apply="apply"
      :remove="remove"
      secret-field
      @changed="refreshChanged"
      @close="dialog = null"
    >
      <template #details="{ source }">
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt class="muted">Active</dt>
          <dd>{{ source.active ? 'yes' : 'no' }}</dd>
          <dt class="muted">Content type</dt>
          <dd>{{ source.config.content_type ?? 'form' }}</dd>
          <dt class="muted">SSL verification</dt>
          <dd>{{ String(source.config.insecure_ssl ?? '0') === '0' ? 'enabled' : 'disabled' }}</dd>
          <dt class="muted">Secret</dt>
          <dd>{{ hasSecret(source) ? 'set' : 'none' }}</dd>
          <dt class="muted">Events</dt>
          <dd class="flex flex-wrap gap-1">
            <code v-for="event in source.events" :key="event" class="code">{{ event }}</code>
          </dd>
        </dl>
      </template>
    </SyncDialog>
  </div>
</template>
