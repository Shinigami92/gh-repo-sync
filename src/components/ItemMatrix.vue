<script setup lang="ts" generic="T">
import type { MatrixRow } from '../lib/matrix';
import { STATUS_META } from '../lib/matrix';

const props = defineProps<{
  repos: string[];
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
}>();

function showsGroup(index: number): boolean {
  if (!props.groupOf) {
    return false;
  }
  const row = props.rows[index];
  const previous = props.rows[index - 1];
  return (
    row !== undefined && (previous === undefined || props.groupOf(previous) !== props.groupOf(row))
  );
}

function outOfSync(row: MatrixRow<T>): number {
  return Object.values(row.statuses).filter((s) => s === 'different' || s === 'missing').length;
}

function cellTitle(row: MatrixRow<T>, repo: string): string {
  const status = row.statuses[repo] ?? 'unknown';
  const label = `${repo}: ${STATUS_META[status].label}`;
  if (status === 'error') {
    return `${label} — ${row.errors[repo] ?? ''}`;
  }
  const changes = row.diffs[repo]?.length;
  return status === 'different' && changes ? `${label} (${changes} differences)` : label;
}

function shortName(repo: string): { owner: string; name: string } {
  const [owner = '', name = ''] = repo.split('/');
  return { owner, name };
}
</script>

<template>
  <div
    class="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:(border-zinc-800 bg-zinc-900)"
  >
    <table class="w-full border-collapse text-sm">
      <thead>
        <tr class="border-b border-zinc-200 dark:border-zinc-800">
          <th
            class="sticky left-0 z-1 min-w-64 bg-white px-3 py-2 text-left text-xs font-medium uppercase dark:bg-zinc-900"
          >
            <span class="muted">Item</span>
          </th>
          <th
            v-for="repo in repos"
            :key="repo"
            class="min-w-24 px-2 py-2 text-center align-bottom text-xs font-normal"
            :class="repo === reference ? 'bg-amber-50 dark:bg-amber-950/40' : ''"
            :title="repo"
          >
            <div class="muted">{{ shortName(repo).owner }}</div>
            <div class="font-medium">
              <span v-if="repo === reference" class="i-lucide-star text-amber-500" />
              {{ shortName(repo).name }}
            </div>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="rows.length === 0">
          <td :colspan="repos.length + 1" class="muted px-3 py-6 text-center">
            {{ emptyText ?? 'Nothing to compare yet. Fetch your repositories first.' }}
          </td>
        </tr>
        <template v-for="(row, index) in rows" :key="row.key">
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
            <td class="sticky left-0 z-1 bg-white px-3 py-2 dark:bg-zinc-900">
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
                    outOfSync(row) > 0 ? `${outOfSync(row)} repositories out of sync` : 'Inspect'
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
                class="w-full rounded px-1 py-1 hover:bg-zinc-100 disabled:cursor-default dark:hover:bg-zinc-800"
                :title="cellTitle(row, repo)"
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
</template>
