<script setup lang="ts">
import { ref } from 'vue';
import { useMatrix } from '../composables/useMatrix';
import { useRepos } from '../composables/useRepos';
import type { Webhook } from '../lib/github';
import { createWebhook, deleteWebhook, updateWebhook } from '../lib/github';
import type { ApplyContext } from '../lib/matrix';
import {
  hasSecret,
  maskUrl,
  webhookComparable,
  webhookInput,
  webhooksByKey,
} from '../lib/webhooks';
import ItemMatrix from './ItemMatrix.vue';
import SyncDialog from './SyncDialog.vue';

const { reference, requireToken } = useRepos();

const { rows, loadedRepos, visibleRepos, hiddenRepos, dialog, dialogRow, open, refreshChanged } =
  useMatrix<Webhook>(
    'webhooks',
    (snapshot, repo) =>
      snapshot.webhooks.data === undefined ? null : webhooksByKey(snapshot.webhooks.data, repo),
    webhookComparable,
  );

/** Webhook URLs often contain credentials, so they are masked unless revealed. */
const revealUrls = ref(false);

function displayUrl(key: string): { host: string; rest: string } {
  const shown = revealUrls.value ? key.replace(/^https?:\/\//u, '') : maskUrl(key);
  const slash = shown.indexOf('/');
  return slash === -1
    ? { host: shown, rest: '' }
    : { host: shown.slice(0, slash), rest: shown.slice(slash) };
}

async function apply({
  source,
  sourceRepo,
  targetRepo,
  target,
  secret,
}: ApplyContext<Webhook>): Promise<void> {
  const token = requireToken(targetRepo);
  const input = webhookInput(source, sourceRepo, targetRepo, secret);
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
    <ItemMatrix
      :repos="visibleRepos"
      :hidden-repos="hiddenRepos"
      :reference="reference"
      :rows="rows"
      empty-text="None of the fetched repositories has a webhook."
      @open="open"
    >
      <template #description>
        Webhooks are matched by payload URL; repository names in URLs become
        <code class="code">{repo}</code> so per-repository hooks match too. Secrets can't be read
        from GitHub, so only whether one is set is compared.
        <button class="ml-1 underline" type="button" @click="revealUrls = !revealUrls">
          {{ revealUrls ? 'Mask URLs' : 'Reveal full URLs' }}
        </button>
      </template>
      <template #label="{ row }">
        <div class="truncate font-mono text-xs">
          <span class="font-semibold">{{ displayUrl(row.key).host }}</span>
          <span class="muted">{{ displayUrl(row.key).rest }}</span>
        </div>
      </template>
    </ItemMatrix>

    <SyncDialog
      v-if="dialog"
      :title="`Webhook: ${displayUrl(dialog.key).host}${displayUrl(dialog.key).rest}`"
      :repos="loadedRepos"
      :values="dialogRow?.values ?? {}"
      :initial-source="dialog.initialSource"
      :initial-targets="dialog.initialTargets"
      :comparable="webhookComparable"
      :warnings="warnings"
      :apply="apply"
      :remove="remove"
      :secret-for="hasSecret"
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
          <dt class="muted">Events ({{ source.events.length }})</dt>
          <dd class="flex flex-wrap gap-1">
            <code v-for="event in source.events" :key="event" class="code">{{ event }}</code>
          </dd>
        </dl>
      </template>
    </SyncDialog>
  </div>
</template>
