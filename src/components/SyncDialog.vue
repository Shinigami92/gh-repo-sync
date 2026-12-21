<script setup lang="ts" generic="T">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRepos } from '../composables/useRepos';
import type { DiffEntry } from '../lib/compare';
import { diff } from '../lib/compare';
import { diffRows, diffSummary } from '../lib/diffRows';
import type { ApplyContext } from '../lib/matrix';
import { plural } from '../lib/text';
import DiffTable from './DiffTable.vue';
import SecretInput from './SecretInput.vue';

type Action = 'create' | 'update' | 'none';

interface Candidate {
  repo: string;
  target: T | undefined;
  action: Action;
  /** False when the repository's token is read-only: shown for comparison only. */
  writable: boolean;
  entries: DiffEntry[];
  /** One line description of the differences, e.g. `events +1 −8`. */
  summary: string;
  warnings: string[];
}

interface Result {
  state: 'running' | 'ok' | 'error';
  message?: string;
}

const props = withDefaults(
  defineProps<{
    title: string;
    /** Repositories whose data for this section is loaded. */
    repos: string[];
    values: Record<string, T | undefined>;
    initialSource: string | null;
    initialTargets: string[];
    comparable: (value: T) => unknown;
    /** Only inspect, never write (e.g. inherited organization rulesets). */
    readonly?: boolean;
    readonlyReason?: string;
    /** Can the item be created where it is missing? Settings, for example, can only be updated. */
    canCreate?: boolean;
    /** Whether the dialog asks for a webhook secret for this source. */
    secretFor?: (source: T) => boolean;
    /** Human readable label for a diff path. */
    pathLabel?: (path: string) => string;
    warnings?: (source: T, sourceRepo: string, targetRepo: string) => string[];
    apply: (context: ApplyContext<T>) => Promise<void>;
    remove?: (repo: string, value: T) => Promise<void>;
  }>(),
  { canCreate: true },
);

const emit = defineEmits<{ close: []; changed: [repos: string[]] }>();

defineSlots<{
  details?(props: { source: T; sourceRepo: string }): unknown;
}>();

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const { canWrite } = useRepos();

const reposWithValue = computed(() => props.repos.filter((r) => props.values[r] !== undefined));

function pickSource(): string | null {
  if (props.initialSource && props.values[props.initialSource] !== undefined) {
    return props.initialSource;
  }
  return reposWithValue.value[0] ?? null;
}

const sourceRepo = ref<string | null>(pickSource());
const source = computed(() => (sourceRepo.value ? props.values[sourceRepo.value] : undefined));

const candidates = computed<Candidate[]>(() => {
  const sourceValue = source.value;
  const from = sourceRepo.value;
  if (sourceValue === undefined || from === null) {
    return [];
  }
  const reference = props.comparable(sourceValue);
  return props.repos
    .filter((repo) => repo !== from)
    .map((repo) => {
      const target = props.values[repo];
      const entries = diff(reference, target === undefined ? undefined : props.comparable(target));
      let action: Action = 'none';
      if (target === undefined) {
        action = props.canCreate ? 'create' : 'none';
      } else if (entries.length > 0) {
        action = 'update';
      }
      return {
        repo,
        target,
        action,
        writable: canWrite(repo),
        entries,
        summary: diffSummary(diffRows(entries), props.pathLabel),
        warnings: action === 'none' ? [] : (props.warnings?.(sourceValue, from, repo) ?? []),
      };
    });
});

const selected = ref<Set<string>>(new Set());
const expanded = ref<Set<string>>(new Set());
const results = ref<Record<string, Result>>({});
/** In-sync repositories are collapsed by default, so long lists stay focused. */
const showInSync = ref(false);
const inSyncCount = computed(
  () =>
    candidates.value.filter((c) => c.action === 'none' && results.value[c.repo] === undefined)
      .length,
);
const listedCandidates = computed(() =>
  showInSync.value
    ? candidates.value
    : candidates.value.filter((c) => c.action !== 'none' || results.value[c.repo] !== undefined),
);

const secret = ref('');
const busy = ref(false);

function resetSelection(targets: ReadonlyArray<string>): void {
  const actionable = new Set(
    candidates.value.filter((c) => c.action !== 'none' && c.writable).map((c) => c.repo),
  );
  selected.value = new Set(targets.filter((t) => actionable.has(t)));
  expanded.value = new Set(targets.length === 1 ? targets : []);
}

resetSelection(props.initialTargets);
watch(sourceRepo, () => {
  results.value = {};
  resetSelection(candidates.value.filter((c) => c.action !== 'none').map((c) => c.repo));
});

const toApply = computed(() =>
  candidates.value.filter((c) => c.action !== 'none' && c.writable && selected.value.has(c.repo)),
);

function toggle(set: Set<string>, repo: string): Set<string> {
  const next = new Set(set);
  if (next.has(repo)) {
    next.delete(repo);
  } else {
    next.add(repo);
  }
  return next;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function applySelected(): Promise<void> {
  const sourceValue = source.value;
  const from = sourceRepo.value;
  if (sourceValue === undefined || from === null) {
    return;
  }
  const targets = toApply.value.map((c) => `${c.repo} (${c.action})`).join('\n');
  if (!confirm(`Write "${props.title}" from ${from} to:\n\n${targets}`)) {
    return;
  }
  busy.value = true;
  const attempted: string[] = [];
  try {
    for (const candidate of toApply.value) {
      attempted.push(candidate.repo);
      results.value = { ...results.value, [candidate.repo]: { state: 'running' } };
      try {
        // oxlint-disable-next-line no-await-in-loop -- one repository after another keeps errors readable
        await props.apply({
          sourceRepo: from,
          source: sourceValue,
          targetRepo: candidate.repo,
          target: candidate.target,
          secret: secret.value,
        });
        results.value = { ...results.value, [candidate.repo]: { state: 'ok' } };
      } catch (error) {
        results.value = {
          ...results.value,
          [candidate.repo]: { state: 'error', message: errorMessage(error) },
        };
      }
    }
  } finally {
    busy.value = false;
    selected.value = new Set();
    emit('changed', attempted);
  }
}

async function removeFrom(repo: string): Promise<void> {
  const value = props.values[repo];
  if (!props.remove || value === undefined) {
    return;
  }
  if (!confirm(`Delete "${props.title}" from ${repo}? This can not be undone.`)) {
    return;
  }
  busy.value = true;
  results.value = { ...results.value, [repo]: { state: 'running' } };
  try {
    await props.remove(repo, value);
    results.value = { ...results.value, [repo]: { state: 'ok', message: 'Deleted' } };
  } catch (error) {
    results.value = { ...results.value, [repo]: { state: 'error', message: errorMessage(error) } };
  } finally {
    busy.value = false;
    emit('changed', [repo]);
  }
}

const ACTION_BADGE: Readonly<Record<Action, { text: string; class: string }>> = {
  create: { text: 'create', class: 'bg-sky-100 text-sky-800 dark:(bg-sky-950 text-sky-300)' },
  update: {
    text: 'update',
    class: 'bg-amber-100 text-amber-800 dark:(bg-amber-950 text-amber-300)',
  },
  none: {
    text: 'in sync',
    class: 'bg-emerald-100 text-emerald-800 dark:(bg-emerald-950 text-emerald-300)',
  },
};

function badgeFor(candidate: Candidate): { text: string; class: string } {
  if (candidate.target === undefined && candidate.action === 'none') {
    return {
      text: 'not available',
      class: 'bg-zinc-100 text-zinc-600 dark:(bg-zinc-800 text-zinc-400)',
    };
  }
  return ACTION_BADGE[candidate.action];
}

onMounted(() => dialog.value?.showModal());
</script>

<template>
  <dialog
    ref="dialog"
    class="m-auto max-h-[90vh] w-[min(64rem,95vw)] rounded-lg border border-zinc-200 bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/40 dark:(border-zinc-800 bg-zinc-900 text-zinc-100)"
    @close="emit('close')"
  >
    <div class="flex max-h-[90vh] flex-col">
      <header
        class="flex items-start gap-3 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800"
      >
        <h2 class="min-w-0 flex-1 break-all font-semibold">{{ title }}</h2>
        <button class="btn btn-sm" type="button" title="Close" @click="dialog?.close()">
          <span class="i-lucide-x" />
        </button>
      </header>

      <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <p
          v-if="readonly"
          class="flex items-center gap-2 rounded-md bg-zinc-100 px-3 py-2 text-sm dark:bg-zinc-800"
        >
          <span class="i-lucide-lock" /> {{ readonlyReason ?? 'This item is read-only.' }}
        </p>

        <label v-if="reposWithValue.length > 0" class="flex flex-wrap items-center gap-2 text-sm">
          <span class="font-medium">Source</span>
          <select v-model="sourceRepo" class="input w-auto">
            <option v-for="repo in reposWithValue" :key="repo" :value="repo">{{ repo }}</option>
          </select>
          <button
            v-if="!readonly && remove && sourceRepo && canWrite(sourceRepo)"
            class="btn btn-sm btn-danger"
            type="button"
            :disabled="busy"
            @click="removeFrom(sourceRepo)"
          >
            <span class="i-lucide-trash-2" /> Delete here
          </button>
        </label>
        <p v-else class="muted text-sm">No repository has this item anymore.</p>

        <slot
          v-if="source !== undefined && sourceRepo"
          name="details"
          :source="source"
          :source-repo="sourceRepo"
        />

        <div v-if="!readonly && source !== undefined && secretFor?.(source)" class="space-y-1">
          <label class="block text-sm font-medium" for="sync-secret">Webhook secret</label>
          <SecretInput
            v-model="secret"
            input-id="sync-secret"
            placeholder="GitHub never reveals secrets — enter it to set it on the targets"
          />
          <p class="muted text-xs">
            Created webhooks get this secret (none if empty). Updated webhooks keep their current
            secret unless you enter one.
          </p>
        </div>

        <ul class="space-y-2">
          <li
            v-for="candidate in listedCandidates"
            :key="candidate.repo"
            class="rounded-md border border-zinc-200 dark:border-zinc-800"
          >
            <div class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <input
                v-if="!readonly"
                type="checkbox"
                class="accent-emerald-600"
                :checked="selected.has(candidate.repo)"
                :disabled="candidate.action === 'none' || !candidate.writable || busy"
                :aria-label="`Sync ${candidate.repo}`"
                @change="selected = toggle(selected, candidate.repo)"
              />
              <span class="font-medium">{{ candidate.repo }}</span>
              <span class="rounded px-1.5 py-0.5 text-xs" :class="badgeFor(candidate).class">
                {{ badgeFor(candidate).text }}
              </span>
              <span
                v-if="!candidate.writable"
                class="muted flex items-center gap-1 text-xs"
                title="This repository uses a read-only token and is only compared"
              >
                <span class="i-lucide-eye" /> compare only
              </span>
              <button
                v-if="candidate.entries.length > 0"
                class="muted text-xs underline"
                type="button"
                @click="expanded = toggle(expanded, candidate.repo)"
              >
                <template v-if="candidate.action === 'create'">
                  {{ expanded.has(candidate.repo) ? 'hide details' : 'show details' }}
                </template>
                <template v-else>{{ candidate.summary }}</template>
              </button>
              <span class="ml-auto flex items-center gap-2">
                <span
                  v-if="results[candidate.repo]"
                  class="flex items-center gap-1 text-xs"
                  :class="{
                    'text-red-600 dark:text-red-400': results[candidate.repo]?.state === 'error',
                    'text-emerald-700 dark:text-emerald-400':
                      results[candidate.repo]?.state === 'ok',
                  }"
                >
                  <span
                    :class="{
                      'i-lucide-loader-circle animate-spin':
                        results[candidate.repo]?.state === 'running',
                      'i-lucide-circle-check': results[candidate.repo]?.state === 'ok',
                      'i-lucide-circle-x': results[candidate.repo]?.state === 'error',
                    }"
                  />
                  {{
                    results[candidate.repo]?.message ??
                    (results[candidate.repo]?.state === 'ok' ? 'Done' : '')
                  }}
                </span>
                <button
                  v-if="!readonly && remove && candidate.target !== undefined && candidate.writable"
                  class="btn btn-sm btn-danger"
                  type="button"
                  :title="`Delete from ${candidate.repo}`"
                  :disabled="busy"
                  @click="removeFrom(candidate.repo)"
                >
                  <span class="i-lucide-trash-2" />
                </button>
              </span>
            </div>
            <ul
              v-if="candidate.warnings.length > 0"
              class="space-y-0.5 px-3 pb-2 text-xs text-amber-700 dark:text-amber-400"
            >
              <li
                v-for="warning in candidate.warnings"
                :key="warning"
                class="flex items-start gap-1"
              >
                <span class="i-lucide-triangle-alert mt-0.5" /> {{ warning }}
              </li>
            </ul>
            <div v-if="expanded.has(candidate.repo)" class="px-3 pb-3">
              <DiffTable
                :entries="candidate.entries"
                :source-label="sourceRepo ?? 'Source'"
                :target-label="candidate.repo"
                :path-label="pathLabel"
              />
            </div>
          </li>
        </ul>
        <button
          v-if="inSyncCount > 0"
          class="muted flex items-center gap-1.5 text-sm underline"
          type="button"
          @click="showInSync = !showInSync"
        >
          <span :class="showInSync ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" />
          {{ showInSync ? 'Hide' : 'Show' }}
          {{ plural(inSyncCount, 'repository', 'repositories') }} already in sync
        </button>
      </div>

      <footer
        v-if="!readonly"
        class="flex items-center gap-2 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800"
      >
        <button
          class="btn btn-sm"
          type="button"
          :disabled="busy"
          @click="resetSelection(candidates.filter((c) => c.action !== 'none').map((c) => c.repo))"
        >
          Select all out of sync
        </button>
        <button class="btn btn-sm" type="button" :disabled="busy" @click="selected = new Set()">
          Select none
        </button>
        <button
          class="btn btn-primary ml-auto"
          type="button"
          :disabled="busy || toApply.length === 0"
          @click="applySelected"
        >
          <span :class="busy ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-upload'" />
          Apply to {{ toApply.length }} {{ toApply.length === 1 ? 'repository' : 'repositories' }}
        </button>
      </footer>
    </div>
  </dialog>
</template>
