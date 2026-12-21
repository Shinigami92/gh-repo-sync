<script setup lang="ts">
import { computed } from 'vue';
import type { DiffEntry } from '../lib/compare';
import { formatValue } from '../lib/compare';
import { diffRows } from '../lib/diffRows';

const props = defineProps<{
  entries: ReadonlyArray<DiffEntry>;
  sourceLabel?: string;
  targetLabel?: string;
  pathLabel?: (path: string) => string;
}>();

const rows = computed(() => diffRows(props.entries));

function label(path: string): string {
  return path === '' ? '(value)' : (props.pathLabel?.(path) ?? path);
}

function relative(path: string, prefix: string): string {
  return path.slice(prefix.length).replace(/^\./u, '') || path;
}

const ADDED = 'bg-emerald-100 text-emerald-800 dark:(bg-emerald-950 text-emerald-300)';
const REMOVED = 'bg-red-100 text-red-800 line-through dark:(bg-red-950 text-red-300)';
</script>

<template>
  <div class="overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
    <table class="w-full text-xs">
      <thead class="muted bg-zinc-50 text-left dark:bg-zinc-950">
        <tr>
          <th class="px-2 py-1">Setting</th>
          <th class="px-2 py-1">{{ sourceLabel ?? 'Source' }}</th>
          <th class="px-2 py-1">{{ targetLabel ?? 'Target' }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.path"
          class="border-t border-zinc-100 align-top dark:border-zinc-800"
        >
          <td class="px-2 py-1 font-mono text-zinc-600 dark:text-zinc-400" :title="row.path">
            {{ label(row.path) }}
          </td>
          <template v-if="row.kind === 'value'">
            <td class="break-all px-2 py-1 font-mono text-emerald-700 dark:text-emerald-400">
              {{ formatValue(row.source) }}
            </td>
            <td class="break-all px-2 py-1 font-mono text-red-700 dark:text-red-400">
              {{ formatValue(row.target) }}
            </td>
          </template>
          <template v-else-if="row.kind === 'set'">
            <td class="px-2 py-1">
              <span v-if="row.added.length === 0" class="muted">—</span>
              <span v-else class="flex flex-wrap gap-1">
                <code
                  v-for="member in row.added"
                  :key="member"
                  class="rounded px-1 py-0.5"
                  :class="ADDED"
                  >+ {{ member }}</code
                >
              </span>
            </td>
            <td class="px-2 py-1">
              <span v-if="row.removed.length === 0" class="muted">—</span>
              <span v-else class="flex flex-wrap gap-1">
                <code
                  v-for="member in row.removed"
                  :key="member"
                  class="rounded px-1 py-0.5"
                  :class="REMOVED"
                  >− {{ member }}</code
                >
              </span>
            </td>
          </template>
          <template v-else>
            <td v-for="side in ['source', 'target'] as const" :key="side" class="px-2 py-1">
              <span v-if="row.side !== side" class="muted">—</span>
              <details v-else>
                <summary class="cursor-pointer">
                  <code class="rounded px-1 py-0.5" :class="side === 'source' ? ADDED : REMOVED">
                    {{ side === 'source' ? '+' : '−' }} {{ row.entries.length }} settings
                  </code>
                </summary>
                <dl class="mt-1 grid grid-cols-[auto_1fr] gap-x-3 font-mono">
                  <template v-for="entry in row.entries" :key="entry.path">
                    <dt class="muted">{{ relative(entry.path, row.path) }}</dt>
                    <dd class="break-all">
                      {{ formatValue(side === 'source' ? entry.reference : entry.target) }}
                    </dd>
                  </template>
                </dl>
              </details>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
    <p class="muted border-t border-zinc-100 px-2 py-1 text-[11px] dark:border-zinc-800">
      Syncing writes the left side to the right: “+” is added, “−” is removed.
    </p>
  </div>
</template>
