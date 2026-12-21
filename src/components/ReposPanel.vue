<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useReorder } from '../composables/useReorder';
import type { RepoSnapshot, Section } from '../composables/useRepos';
import { useRepos } from '../composables/useRepos';
import { DEFAULT_OWNER, useVault } from '../composables/useVault';
import { matchesFilter, useViewOptions } from '../composables/useViewOptions';
import { ownerOf } from '../lib/compare';
import { timeAgo } from '../lib/text';
import { ownersOf } from '../lib/token';
import ImportRepos from './ImportRepos.vue';

const emit = defineEmits<{ goToTokens: [] }>();

const vault = useVault();
const {
  repos,
  reference,
  snapshots,
  loading,
  addRepos,
  removeRepo,
  moveRepo,
  placeRepo,
  refreshRepo,
  refreshAll,
  refreshMany,
} = useRepos();

const view = useViewOptions();
const shownRepos = computed(() => repos.value.filter((r) => matchesFilter(r, view.value.filter)));

const reorder = useReorder(() => repos.value, placeRepo, 'y');
/** Rows only become draggable while the grip handle is held, so text stays selectable. */
const dragHandle = ref<string | null>(null);

const input = ref('');
/** Ticks so relative "fetched" times stay current. */
const now = ref(Date.now());
const ticker = setInterval(() => {
  now.value = Date.now();
}, 30_000);
onUnmounted(() => {
  clearInterval(ticker);
});
const invalid = ref<string[]>([]);
const refreshingAll = ref(false);

const anyLoading = computed(() => Object.values(loading.value).some(Boolean));
const ownersWithoutToken = computed(() =>
  ownersOf(repos.value).filter((o) => vault.tokenFor(o) === null),
);
const fetchable = computed(() => repos.value.filter((r) => vault.tokenFor(ownerOf(r)) !== null));

function add(): void {
  const result = addRepos(input.value);
  invalid.value = result.invalid;
  input.value = result.invalid.join('\n');
  void refreshMany(result.added);
}

async function refreshEverything(): Promise<void> {
  refreshingAll.value = true;
  try {
    await refreshAll();
  } finally {
    refreshingAll.value = false;
  }
}

function remove(repo: string): void {
  if (confirm(`Remove ${repo} from the list? Nothing changes on GitHub.`)) {
    removeRepo(repo);
  }
}

function tokenLabel(repo: string): { text: string; ok: boolean } {
  const owner = ownerOf(repo).toLowerCase();
  const entry =
    vault.tokens.value.find((t) => t.owner === owner) ??
    vault.tokens.value.find((t) => t.owner === DEFAULT_OWNER);
  if (entry === undefined) {
    return { text: 'no token', ok: false };
  }
  const text = entry.owner === owner ? 'own token' : 'default token';
  return { text: entry.readOnly === true ? `${text} (read-only)` : text, ok: true };
}

function sectionSummary(section: Section<unknown> | undefined): { text: string; error?: string } {
  if (!section) {
    return { text: '—' };
  }
  if (section.error) {
    return { text: 'error', error: section.error };
  }
  if (Array.isArray(section.data)) {
    return { text: String(section.data.length) };
  }
  return { text: section.data ? 'ok' : '—' };
}

const SECTIONS: ReadonlyArray<{ key: keyof Omit<RepoSnapshot, 'fetchedAt'>; label: string }> = [
  { key: 'repository', label: 'Settings' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'rulesets', label: 'Rulesets' },
];
</script>

<template>
  <div class="space-y-6">
    <div class="card space-y-3">
      <form class="space-y-3" @submit.prevent="add">
        <h2 class="flex items-center gap-2 font-semibold">
          <span class="i-lucide-folder-plus" /> Add repositories
        </h2>
        <textarea
          v-model="input"
          class="input min-h-20 font-mono"
          placeholder="owner/repo or https://github.com/owner/repo — separate several with spaces, commas or new lines"
          spellcheck="false"
          @keydown.enter.ctrl.prevent="add"
          @keydown.enter.meta.prevent="add"
        />
        <p v-if="invalid.length > 0" class="text-sm text-red-600 dark:text-red-400">
          Not a repository: {{ invalid.join(', ') }}
        </p>
        <button class="btn btn-primary" type="submit" :disabled="!input.trim()">
          <span class="i-lucide-plus" /> Add
        </button>
      </form>
      <ImportRepos />
    </div>

    <section class="card">
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <h2 class="flex items-center gap-2 font-semibold">
          <span class="i-lucide-folder-git-2" /> Repositories
          <span class="muted text-sm font-normal">({{ repos.length }})</span>
        </h2>
        <label v-if="repos.length > 5" class="relative ml-2 w-64">
          <span class="i-lucide-search muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="view.filter"
            type="search"
            class="input py-1 pl-8"
            placeholder="Filter, e.g. hsml-lab"
            aria-label="Filter repositories"
          />
        </label>
        <span v-if="view.filter.trim() !== ''" class="muted text-xs">
          {{ shownRepos.length }} shown · also applies to the comparison tabs
        </span>
        <button
          class="btn btn-sm ml-auto"
          type="button"
          :disabled="fetchable.length === 0 || anyLoading"
          :title="fetchable.length === 0 ? 'Add a token first' : undefined"
          @click="refreshEverything"
        >
          <span class="i-lucide-refresh-cw" :class="{ 'animate-spin': refreshingAll }" /> Fetch all
        </button>
      </div>

      <p v-if="repos.length === 0" class="muted text-sm">
        No repositories yet. Add some above, then make sure there is a
        <button class="underline" type="button" @click="emit('goToTokens')">token</button> for each
        owner.
      </p>

      <div
        v-if="ownersWithoutToken.length > 0"
        class="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:(border-amber-800 bg-amber-950/50 text-amber-200)"
      >
        <span class="i-lucide-key-round" />
        <span>
          No token for <strong>{{ ownersWithoutToken.join(', ') }}</strong> — these repositories
          can't be fetched yet.
        </span>
        <button class="btn btn-sm ml-auto" type="button" @click="emit('goToTokens')">
          Add token
        </button>
      </div>

      <div v-if="repos.length > 0" class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="muted text-left text-xs uppercase">
            <tr>
              <th class="w-6" aria-label="Drag to reorder" />
              <th
                class="py-1 pr-3"
                title="Reference repository other repositories are compared with"
              >
                Ref
              </th>
              <th class="py-1 pr-3">Repository</th>
              <th class="py-1 pr-3">Token</th>
              <th v-for="s in SECTIONS" :key="s.key" class="py-1 pr-3">{{ s.label }}</th>
              <th class="py-1 pr-3">Fetched</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="repo in shownRepos"
              :key="repo"
              class="border-t border-zinc-100 dark:border-zinc-800"
              :class="{
                'opacity-40': reorder.dragged.value === repo,
                'shadow-[inset_0_2px_0_0_#10b981]': reorder.sideOf(repo) === 'before',
                'shadow-[inset_0_-2px_0_0_#10b981]': reorder.sideOf(repo) === 'after',
              }"
              :draggable="dragHandle === repo"
              @dragstart="reorder.start($event, repo)"
              @dragover="reorder.over($event, repo)"
              @drop="reorder.drop($event)"
              @dragend="
                reorder.end();
                dragHandle = null;
              "
            >
              <td class="py-2">
                <span
                  class="i-lucide-grip-vertical muted block cursor-grab active:cursor-grabbing"
                  title="Drag to reorder"
                  @mousedown="dragHandle = repo"
                  @mouseup="dragHandle = null"
                />
              </td>
              <td class="py-2 pr-3">
                <input
                  v-model="reference"
                  type="radio"
                  name="reference"
                  :value="repo"
                  class="accent-emerald-600"
                  :aria-label="`Use ${repo} as reference`"
                />
              </td>
              <td class="py-2 pr-3 font-medium">
                <a
                  :href="`https://github.com/${repo}`"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="hover:underline"
                  >{{ repo }}</a
                >
                <span v-if="snapshots[repo]?.repository.data?.archived" class="muted ml-1 text-xs"
                  >(archived)</span
                >
              </td>
              <td class="py-2 pr-3">
                <span
                  :class="tokenLabel(repo).ok ? 'muted' : 'text-red-600 dark:text-red-400'"
                  class="text-xs"
                  >{{ tokenLabel(repo).text }}</span
                >
              </td>
              <td v-for="s in SECTIONS" :key="s.key" class="py-2 pr-3">
                <span
                  v-if="sectionSummary(snapshots[repo]?.[s.key]).error"
                  class="inline-flex cursor-help items-center gap-1 text-red-600 dark:text-red-400"
                  :title="sectionSummary(snapshots[repo]?.[s.key]).error"
                >
                  <span class="i-lucide-triangle-alert" /> error
                </span>
                <span v-else>{{ sectionSummary(snapshots[repo]?.[s.key]).text }}</span>
              </td>
              <td
                class="muted whitespace-nowrap py-2 pr-3 text-xs"
                :title="
                  snapshots[repo] ? new Date(snapshots[repo].fetchedAt).toLocaleString() : undefined
                "
              >
                {{ snapshots[repo] ? timeAgo(snapshots[repo].fetchedAt, now) : 'never' }}
              </td>
              <td class="whitespace-nowrap py-2 text-right">
                <button
                  class="btn btn-sm"
                  type="button"
                  :title="tokenLabel(repo).ok ? 'Fetch' : 'Add a token for this owner first'"
                  :disabled="loading[repo] || !tokenLabel(repo).ok"
                  @click="refreshRepo(repo)"
                >
                  <span class="i-lucide-refresh-cw" :class="{ 'animate-spin': loading[repo] }" />
                </button>
                <button
                  class="btn btn-sm ml-1"
                  type="button"
                  title="Move up"
                  :disabled="repos.indexOf(repo) === 0"
                  @click="moveRepo(repo, -1)"
                >
                  <span class="i-lucide-arrow-up" />
                </button>
                <button
                  class="btn btn-sm ml-1"
                  type="button"
                  title="Move down"
                  :disabled="repos.indexOf(repo) === repos.length - 1"
                  @click="moveRepo(repo, 1)"
                >
                  <span class="i-lucide-arrow-down" />
                </button>
                <button
                  class="btn btn-sm btn-danger ml-1"
                  type="button"
                  title="Remove"
                  @click="remove(repo)"
                >
                  <span class="i-lucide-trash-2" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
