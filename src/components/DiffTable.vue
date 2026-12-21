<script setup lang="ts">
import { computed } from 'vue';
import type { DiffEntry } from '../lib/compare';
import { formatValue } from '../lib/compare';

const props = defineProps<{
  entries: ReadonlyArray<DiffEntry>;
  sourceLabel?: string;
  targetLabel?: string;
  pathLabel?: (path: string) => string;
}>();

/** `parent[member]` paths produced for set-like lists (see `flatten`). */
const MEMBER_PATTERN = /^(.*)\[([^\]]*)\]$/u;

type Row =
  | {
      readonly kind: 'value';
      readonly path: string;
      readonly source: unknown;
      readonly target: unknown;
    }
  | {
      readonly kind: 'set';
      readonly path: string;
      readonly onlySource: string[];
      readonly onlyTarget: string[];
    };

/**
 * Collapse list membership differences ("events[push] | true | —") into one row
 * per list that names the entries only one side has.
 */
const rows = computed<Row[]>(() => {
  const result: Row[] = [];
  const sets = new Map<string, { onlySource: string[]; onlyTarget: string[] }>();
  // Fields of list elements that only one side has are covered by the "+ x" chip.
  const oneSided = props.entries
    .filter(
      (e) =>
        MEMBER_PATTERN.test(e.path) && (e.reference === undefined) !== (e.target === undefined),
    )
    .map((e) => `${e.path}.`);
  for (const entry of props.entries) {
    if (oneSided.some((prefix) => entry.path.startsWith(prefix))) {
      continue;
    }
    const match = entry.path.match(MEMBER_PATTERN);
    const isMembership =
      match !== null &&
      ((entry.reference === true && entry.target === undefined) ||
        (entry.reference === undefined && entry.target === true));
    if (!isMembership) {
      result.push({
        kind: 'value',
        path: entry.path,
        source: entry.reference,
        target: entry.target,
      });
      continue;
    }
    const [, parent = '', member = ''] = match;
    let set = sets.get(parent);
    if (set === undefined) {
      set = { onlySource: [], onlyTarget: [] };
      sets.set(parent, set);
      result.push({ kind: 'set', path: parent, ...set });
    }
    (entry.reference === true ? set.onlySource : set.onlyTarget).push(member);
  }
  return result;
});

function label(path: string): string {
  return path === '' ? '(value)' : (props.pathLabel?.(path) ?? path);
}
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
          <template v-else>
            <td class="px-2 py-1">
              <span v-if="row.onlySource.length === 0" class="muted">—</span>
              <span v-else class="flex flex-wrap gap-1">
                <code
                  v-for="member in row.onlySource"
                  :key="member"
                  class="rounded bg-emerald-100 px-1 py-0.5 text-emerald-800 dark:(bg-emerald-950 text-emerald-300)"
                  >+ {{ member }}</code
                >
              </span>
            </td>
            <td class="px-2 py-1">
              <span v-if="row.onlyTarget.length === 0" class="muted">—</span>
              <span v-else class="flex flex-wrap gap-1">
                <code
                  v-for="member in row.onlyTarget"
                  :key="member"
                  class="rounded bg-red-100 px-1 py-0.5 text-red-800 dark:(bg-red-950 text-red-300)"
                  >+ {{ member }}</code
                >
              </span>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
    <p class="muted border-t border-zinc-100 px-2 py-1 text-[11px] dark:border-zinc-800">
      Values on the left are written to the right. “+ x” marks list entries only one side has.
    </p>
  </div>
</template>
