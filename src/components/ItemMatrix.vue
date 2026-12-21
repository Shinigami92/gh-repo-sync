<script setup lang="ts" generic="T">
import { computed, ref } from 'vue';
import { useReorder } from '../composables/useReorder';
import { useRepos } from '../composables/useRepos';
import type { CellStatus, MatrixRow } from '../lib/matrix';
import { STATUS_META } from '../lib/matrix';
import { plural } from '../lib/text';

const props = defineProps<{
  repos: string[];
  /** Registered repositories that are not shown because they were never fetched. */
  hiddenRepos?: string[];
  reference: string | null;
  rows: Array<MatrixRow<T>>;
  /** Optional group heading per row; a heading is rendered whenever it changes. */
  groupOf?: (row: MatrixRow<T>) => string;
  /** Rows that can not be synced (only inspected). */
  isReadonly?: (row: MatrixRow<T>) => boolean;
  emptyText?: string;
}>();

const emit = defineEmits<{ open: [row: MatrixRow<T>, repo: string | null] }>();

defineSlots<{
  label(props: { row: MatrixRow<T> }): unknown;
  cell?(props: { row: MatrixRow<T>; repo: string }): unknown;
  description?(props: Record<string, never>): unknown;
}>();

const { reference: referenceRepo, canWrite, repos: allRepos, placeRepo } = useRepos();

/**
 * Columns are reordered in the full repository list (which also contains
 * hidden repositories), so drop positions are translated to that list.
 */
const reorder = useReorder(
  () => props.repos,
  (repo, index) => {
    const anchor = props.repos.filter((r) => r !== repo)[index];
    const others = allRepos.value.filter((r) => r !== repo);
    placeRepo(repo, anchor === undefined ? others.length : others.indexOf(anchor));
  },
  'x',
);
const onlyDifferences = ref(false);

const OUT_OF_SYNC: ReadonlySet<CellStatus> = new Set(['different', 'missing']);
const DIFFERING: ReadonlySet<CellStatus> = new Set(['different', 'missing', 'extra']);
const LEGEND: ReadonlyArray<CellStatus> = [
  'reference',
  'same',
  'different',
  'missing',
  'extra',
  'absent',
  'error',
];

function outOfSync(row: MatrixRow<T>): number {
  return Object.values(row.statuses).filter((s) => OUT_OF_SYNC.has(s)).length;
}

const shownRows = computed(() =>
  onlyDifferences.value
    ? props.rows.filter((row) => Object.values(row.statuses).some((s) => DIFFERING.has(s)))
    : props.rows,
);

function showsGroup(index: number): boolean {
  if (!props.groupOf) {
    return false;
  }
  const row = shownRows.value[index];
  const previous = shownRows.value[index - 1];
  return (
    row !== undefined && (previous === undefined || props.groupOf(previous) !== props.groupOf(row))
  );
}

function cellTitle(row: MatrixRow<T>, repo: string): string {
  const status = row.statuses[repo] ?? 'unknown';
  const label = `${repo}: ${STATUS_META[status].label}`;
  if (status === 'error') {
    return `${label} — ${row.errors[repo] ?? ''}`;
  }
  const changes = row.diffs[repo]?.length ?? 0;
  return status === 'different' && changes > 0
    ? `${label} (${plural(changes, 'difference')})`
    : label;
}

function shortName(repo: string): { owner: string; name: string } {
  const [owner = '', name = ''] = repo.split('/');
  return { owner, name };
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <div class="muted min-w-0 flex-1">
        <slot name="description" />
      </div>
      <label class="flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
        <input v-model="onlyDifferences" type="checkbox" class="accent-emerald-600" />
        Only differences
      </label>
    </div>

    <p
      v-if="hiddenRepos && hiddenRepos.length > 0"
      class="muted flex flex-wrap items-center gap-1.5 text-xs"
    >
      <span class="i-lucide-eye-off" />
      {{ plural(hiddenRepos.length, 'repository', 'repositories') }} not fetched yet and hidden:
      {{ hiddenRepos.join(', ') }} —
      <a href="#repositories" class="underline">manage repositories</a>
    </p>

    <div
      class="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:(border-zinc-800 bg-zinc-900)"
    >
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr class="border-b border-zinc-200 dark:border-zinc-800">
            <th
              class="sticky left-0 z-1 min-w-64 max-w-md bg-white px-3 py-2 text-left text-xs font-medium uppercase dark:bg-zinc-900"
            >
              <span class="muted">Item</span>
            </th>
            <th
              v-for="repo in repos"
              :key="repo"
              class="min-w-24 px-1 py-1 text-center align-bottom text-xs font-normal"
              :class="[
                repo === reference ? 'bg-amber-50 dark:bg-amber-950/40' : '',
                {
                  'opacity-40': reorder.dragged.value === repo,
                  'shadow-[inset_2px_0_0_0_#10b981]': reorder.sideOf(repo) === 'before',
                  'shadow-[inset_-2px_0_0_0_#10b981]': reorder.sideOf(repo) === 'after',
                },
              ]"
              draggable="true"
              @dragstart="reorder.start($event, repo)"
              @dragover="reorder.over($event, repo)"
              @drop="reorder.drop($event)"
              @dragend="reorder.end()"
            >
              <button
                type="button"
                class="w-full rounded px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                :title="
                  repo === reference
                    ? `${repo} (reference) — drag to reorder`
                    : `Use ${repo} as reference — drag to reorder`
                "
                @click="referenceRepo = repo"
              >
                <span class="muted block">{{ shortName(repo).owner }}</span>
                <span class="block whitespace-nowrap font-medium">
                  <span v-if="repo === reference" class="i-lucide-star text-amber-500" />
                  <span
                    v-if="!canWrite(repo)"
                    class="i-lucide-eye muted"
                    title="Read-only token: compared, never changed"
                  />
                  {{ shortName(repo).name }}
                </span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="shownRows.length === 0">
            <td :colspan="repos.length + 1" class="muted px-3 py-6 text-center">
              {{
                rows.length > 0
                  ? 'No differences — everything matches the reference.'
                  : (emptyText ?? 'Nothing to compare yet. Fetch your repositories first.')
              }}
            </td>
          </tr>
          <template v-for="(row, index) in shownRows" :key="row.key">
            <tr v-if="showsGroup(index)" class="bg-zinc-50 dark:bg-zinc-950">
              <td
                :colspan="repos.length + 1"
                class="sticky left-0 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500"
              >
                {{ groupOf?.(row) }}
              </td>
            </tr>
            <tr
              class="border-t border-zinc-100 hover:bg-zinc-50 dark:(border-zinc-800 hover:bg-zinc-800/40)"
            >
              <td class="sticky left-0 z-1 max-w-md bg-white px-3 py-2 dark:bg-zinc-900">
                <div class="flex items-center gap-2">
                  <div class="min-w-0 flex-1">
                    <slot name="label" :row="row" />
                  </div>
                  <span v-if="isReadonly?.(row)" class="i-lucide-lock muted" title="Read-only" />
                  <button
                    class="btn btn-sm"
                    :class="{ 'btn-primary': !isReadonly?.(row) && outOfSync(row) > 0 }"
                    type="button"
                    :title="
                      outOfSync(row) > 0
                        ? `${plural(outOfSync(row), 'repository', 'repositories')} out of sync — review`
                        : 'Inspect'
                    "
                    :aria-label="
                      outOfSync(row) > 0
                        ? `Review ${plural(outOfSync(row), 'repository', 'repositories')} out of sync`
                        : 'Inspect'
                    "
                    @click="emit('open', row, null)"
                  >
                    <span
                      :class="
                        !isReadonly?.(row) && outOfSync(row) > 0
                          ? 'i-lucide-refresh-cw'
                          : 'i-lucide-eye'
                      "
                    />
                    <span v-if="outOfSync(row) > 0">{{ outOfSync(row) }}</span>
                  </button>
                </div>
              </td>
              <td
                v-for="repo in repos"
                :key="repo"
                class="px-2 py-1 text-center"
                :class="repo === reference ? 'bg-amber-50/60 dark:bg-amber-950/20' : ''"
              >
                <button
                  type="button"
                  class="w-full rounded px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  :title="cellTitle(row, repo)"
                  :aria-label="cellTitle(row, repo)"
                  @click="emit('open', row, repo)"
                >
                  <slot name="cell" :row="row" :repo="repo">
                    <span :class="STATUS_META[row.statuses[repo] ?? 'unknown'].icon" />
                  </slot>
                </button>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <ul class="muted flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
      <li v-for="status in LEGEND" :key="status" class="flex items-center gap-1">
        <span :class="STATUS_META[status].icon" /> {{ STATUS_META[status].label }}
      </li>
    </ul>
  </div>
</template>
