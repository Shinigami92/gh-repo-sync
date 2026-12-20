<script setup lang="ts">
import type { DiffEntry } from '../lib/compare';
import { formatValue } from '../lib/compare';

defineProps<{
  entries: DiffEntry[];
  sourceLabel?: string;
  targetLabel?: string;
}>();
</script>

<template>
  <div class="overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
    <table class="w-full text-xs">
      <thead class="muted bg-zinc-50 text-left dark:bg-zinc-950">
        <tr>
          <th class="px-2 py-1">Path</th>
          <th class="px-2 py-1">{{ sourceLabel ?? 'Source' }}</th>
          <th class="px-2 py-1">{{ targetLabel ?? 'Target' }}</th>
        </tr>
      </thead>
      <tbody class="font-mono">
        <tr
          v-for="entry in entries"
          :key="entry.path"
          class="border-t border-zinc-100 align-top dark:border-zinc-800"
        >
          <td class="px-2 py-1 text-zinc-600 dark:text-zinc-400">{{ entry.path || '(value)' }}</td>
          <td class="break-all px-2 py-1 text-emerald-700 dark:text-emerald-400">
            {{ formatValue(entry.reference) }}
          </td>
          <td class="break-all px-2 py-1 text-red-700 dark:text-red-400">
            {{ formatValue(entry.target) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
