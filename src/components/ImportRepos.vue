<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRepos } from '../composables/useRepos';
import { DEFAULT_OWNER, useVault } from '../composables/useVault';
import { matchesFilter } from '../composables/useViewOptions';
import type { RepositorySummary } from '../lib/ownerRepos';
import { listOwnerRepositories } from '../lib/ownerRepos';
import { plural, timeAgo } from '../lib/text';
import { ownersOf } from '../lib/token';

const vault = useVault();
const { repos, addRepos, refreshMany } = useRepos();

const owner = ref('');
const loadedOwner = ref('');
const available = ref<RepositorySummary[]>([]);
const selected = ref<Set<string>>(new Set());
const filter = ref('');
const includeArchived = ref(false);
const includeForks = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);

const knownOwners = computed(() => [
  ...new Set([
    ...ownersOf(repos.value),
    ...vault.tokens.value.map((t) => t.owner).filter((o) => o !== DEFAULT_OWNER),
  ]),
]);

const registered = computed(() => new Set(repos.value.map((r) => r.toLowerCase())));

const shown = computed(() =>
  available.value.filter(
    (r) =>
      (includeArchived.value || !r.archived) &&
      (includeForks.value || !r.fork) &&
      matchesFilter(r.full_name, filter.value),
  ),
);

const selectable = computed(() =>
  shown.value.filter((r) => !registered.value.has(r.full_name.toLowerCase())),
);

async function load(): Promise<void> {
  const name = owner.value.trim();
  const entry =
    vault.tokens.value.find((t) => t.owner === name.toLowerCase()) ??
    vault.tokens.value.find((t) => t.owner === DEFAULT_OWNER) ??
    vault.tokens.value[0];
  if (name === '' || entry === undefined) {
    error.value = entry === undefined ? 'Add a token first.' : null;
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    available.value = await listOwnerRepositories(entry.token, name, entry.login);
    loadedOwner.value = name;
    selected.value = new Set();
    filter.value = '';
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : String(error_);
  } finally {
    busy.value = false;
  }
}

function toggle(name: string): void {
  const next = new Set(selected.value);
  if (next.has(name)) {
    next.delete(name);
  } else {
    next.add(name);
  }
  selected.value = next;
}

function selectAllShown(): void {
  selected.value = new Set([...selected.value, ...selectable.value.map((r) => r.full_name)]);
}

function addSelected(): void {
  const { added } = addRepos([...selected.value].join('\n'));
  selected.value = new Set();
  void refreshMany(added);
}

function close(): void {
  available.value = [];
  loadedOwner.value = '';
  selected.value = new Set();
}
</script>

<template>
  <div class="space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
    <form class="flex flex-wrap items-end gap-2" @submit.prevent="load">
      <label class="block min-w-56 flex-1 space-y-1 sm:flex-none">
        <span class="text-sm font-medium">Or pick from a user or organization</span>
        <input
          v-model="owner"
          class="input"
          list="import-owners"
          placeholder="e.g. hsml-lab"
          autocomplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          data-form-type="other"
        />
        <datalist id="import-owners">
          <option v-for="o in knownOwners" :key="o" :value="o" />
        </datalist>
      </label>
      <button class="btn" type="submit" :disabled="busy || owner.trim() === ''">
        <span :class="busy ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-list'" />
        List repositories
      </button>
    </form>
    <p v-if="error" class="text-sm text-red-600 dark:text-red-400">{{ error }}</p>

    <div
      v-if="loadedOwner"
      class="space-y-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span class="font-medium">
          {{ loadedOwner }}: {{ plural(available.length, 'repository', 'repositories') }}
        </span>
        <input
          v-model="filter"
          type="search"
          class="input w-56"
          placeholder="Filter"
          aria-label="Filter repositories"
        />
        <label class="flex cursor-pointer items-center gap-1.5">
          <input v-model="includeArchived" type="checkbox" class="accent-emerald-600" />
          Archived
        </label>
        <label class="flex cursor-pointer items-center gap-1.5">
          <input v-model="includeForks" type="checkbox" class="accent-emerald-600" />
          Forks
        </label>
        <button class="btn btn-sm ml-auto" type="button" @click="close">
          <span class="i-lucide-x" /> Close
        </button>
      </div>

      <ul class="max-h-72 overflow-auto text-sm">
        <li v-for="repo in shown" :key="repo.full_name">
          <label
            class="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
            :class="{ 'cursor-default opacity-50': registered.has(repo.full_name.toLowerCase()) }"
          >
            <input
              type="checkbox"
              class="accent-emerald-600"
              :checked="
                registered.has(repo.full_name.toLowerCase()) || selected.has(repo.full_name)
              "
              :disabled="registered.has(repo.full_name.toLowerCase())"
              @change="toggle(repo.full_name)"
            />
            <span class="font-medium">{{ repo.full_name.split('/')[1] }}</span>
            <span v-if="repo.private" class="muted text-xs">private</span>
            <span v-if="repo.archived" class="muted text-xs">archived</span>
            <span v-if="repo.fork" class="muted text-xs">fork</span>
            <span class="muted min-w-0 flex-1 truncate text-xs">{{ repo.description }}</span>
            <span v-if="repo.pushed_at" class="muted whitespace-nowrap text-xs">
              pushed {{ timeAgo(repo.pushed_at) }}
            </span>
          </label>
        </li>
        <li v-if="shown.length === 0" class="muted px-1 py-2">No repositories match.</li>
      </ul>

      <div class="flex flex-wrap items-center gap-2">
        <button
          class="btn btn-sm"
          type="button"
          :disabled="selectable.length === 0"
          @click="selectAllShown"
        >
          Select all shown ({{ selectable.length }})
        </button>
        <button class="btn btn-sm" type="button" @click="selected = new Set()">Select none</button>
        <button
          class="btn btn-primary ml-auto"
          type="button"
          :disabled="selected.size === 0"
          @click="addSelected"
        >
          <span class="i-lucide-plus" /> Add
          {{ plural(selected.size, 'repository', 'repositories') }}
        </button>
      </div>
    </div>
  </div>
</template>
