<script setup lang="ts" generic="T">
import { computed } from 'vue';
import { useReorder } from '../composables/useReorder';
import { useRepos } from '../composables/useRepos';
import { matchesFilter, useViewOptions } from '../composables/useViewOptions';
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
  /** Short text for a value, shown in cell tooltips (useful in compact mode). */
  describe?: (value: T) => string;
}>();

const emit = defineEmits<{ open: [row: MatrixRow<T>, repo: string | null] }>();

defineSlots<{
  label(props: { row: MatrixRow<T> }): unknown;
  cell?(props: { row: MatrixRow<T>; repo: string; compact: boolean }): unknown;
  description?(props: Record<string, never>): unknown;
}>();

const { reference: referenceRepo, canWrite, repos: allRepos, placeRepo } = useRepos();
const view = useViewOptions();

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

function differs(row: MatrixRow<T>, repo: string): boolean {
  const status = row.statuses[repo];
  return status !== undefined && (DIFFERING.has(status) || status === 'error');
}

/** Columns after the text filter; the reference always stays visible. */
const filteredRepos = computed(() =>
  props.repos.filter((r) => r === props.reference || matchesFilter(r, view.value.filter)),
);

const shownRows = computed(() =>
  view.value.onlyDifferences
    ? props.rows.filter((row) => filteredRepos.value.some((r) => differs(row, r)))
    : props.rows,
);

/** With "only differences", repositories that match the reference everywhere are hidden too. */
const shownRepos = computed(() =>
  view.value.onlyDifferences
    ? filteredRepos.value.filter(
        (r) => r === props.reference || shownRows.value.some((row) => differs(row, r)),
      )
    : filteredRepos.value,
);

/**
 * Columns are reordered in the full repository list (which also contains
 * hidden repositories), so drop positions are translated to that list.
 */

const reorder = useReorder(
  () => shownRepos.value,
  (repo, index) => {
    const anchor = shownRepos.value.filter((r) => r !== repo)[index];
    const others = allRepos.value.filter((r) => r !== repo);
    placeRepo(repo, anchor === undefined ? others.length : others.indexOf(anchor));
  },
  'x',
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
  const value = row.values[repo];
  const described = value === undefined || !props.describe ? '' : ` = ${props.describe(value)}`;
  const label = `${repo}${described}: ${STATUS_META[status].label}`;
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
    </div>

    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <label class="relative w-full sm:w-72">
        <span class="i-lucide-search muted absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          v-model="view.filter"
          type="search"
          class="input pl-8"
          placeholder="Filter repositories, e.g. hsml-lab"
          aria-label="Filter repositories"
        />
      </label>
      <label class="flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
        <input v-model="view.onlyDifferences" type="checkbox" class="accent-emerald-600" />
        Only differences
      </label>
      <label
        class="flex cursor-pointer items-center gap-1.5 whitespace-nowrap"
        title="Narrow columns with status icons; hover a cell for its value"
      >
        <input v-model="view.compact" type="checkbox" class="accent-emerald-600" />
        Compact
      </label>
      <span class="muted ml-auto text-xs">
        {{ shownRepos.length }} of {{ repos.length }} repositories · {{ shownRows.length }} of
        {{ rows.length }} items
      </span>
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
      class="max-h-[calc(100vh-14rem)] min-h-64 overflow-auto rounded-lg border border-zinc-200 bg-white dark:(border-zinc-800 bg-zinc-900)"
      :class="{ 'w-fit max-w-full': view.compact }"
    >
      <table class="border-collapse text-sm" :class="view.compact ? 'w-auto' : 'w-full'">
        <thead>
          <tr>
            <th
              class="sticky left-0 top-0 z-3 min-w-64 max-w-md border-b border-zinc-200 bg-white px-3 py-2 text-left align-bottom text-xs font-medium uppercase dark:(border-zinc-800 bg-zinc-900)"
            >
              <span class="muted">Item</span>
            </th>
            <th
              v-for="repo in shownRepos"
              :key="repo"
              class="sticky top-0 z-2 border-b border-zinc-200 px-1 py-1 text-center align-bottom text-xs font-normal dark:border-zinc-800"
              :class="[
                view.compact ? 'w-9' : 'min-w-24',
                repo === reference ? 'bg-amber-50 dark:bg-amber-950' : 'bg-white dark:bg-zinc-900',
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
                <span
                  v-if="view.compact"
                  class="mx-auto block max-h-48 truncate whitespace-nowrap font-medium [writing-mode:vertical-rl] rotate-180"
                >
                  <span v-if="repo === reference" class="i-lucide-star text-amber-500" />
                  {{ shortName(repo).name }}
                </span>
                <span v-if="!view.compact" class="muted block">{{ shortName(repo).owner }}</span>
                <span v-if="!view.compact" class="block whitespace-nowrap font-medium">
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
            <td :colspan="shownRepos.length + 1" class="muted px-3 py-6 text-center">
              {{
                rows.length > 0
                  ? 'No differences — everything matches the reference.'
                  : (emptyText ?? 'Nothing to compare yet. Fetch your repositories first.')
              }}
            </td>
          </tr>
          <template v-for="(row, index) in shownRows" :key="row.key">
            <tr v-if="showsGroup(index)" class="bg-zinc-50 dark:bg-zinc-950">
              <!-- A sticky cell spanning every column could not stick, so the title gets its own cell. -->
              <td
                class="sticky left-0 z-1 whitespace-nowrap bg-zinc-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-950"
              >
                {{ groupOf?.(row) }}
              </td>
              <td :colspan="shownRepos.length" />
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
                v-for="repo in shownRepos"
                :key="repo"
                class="text-center"
                :class="[
                  view.compact ? 'px-0.5 py-0.5' : 'px-2 py-1',
                  repo === reference ? 'bg-amber-50/60 dark:bg-amber-950/20' : '',
                ]"
              >
                <button
                  type="button"
                  class="w-full rounded py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  :class="view.compact ? 'px-0' : 'px-1'"
                  :title="cellTitle(row, repo)"
                  :aria-label="cellTitle(row, repo)"
                  @click="emit('open', row, repo)"
                >
                  <slot name="cell" :row="row" :repo="repo" :compact="view.compact">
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
