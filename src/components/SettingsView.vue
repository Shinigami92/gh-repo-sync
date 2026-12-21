<script setup lang="ts">
import { computed, ref } from 'vue';
import { useMatrix } from '../composables/useMatrix';
import { useRepos } from '../composables/useRepos';
import { diff, formatValue, getPath } from '../lib/compare';
import type { Repository } from '../lib/github';
import { updateRepository } from '../lib/github';
import type { ApplyContext, CellStatus, MatrixRow } from '../lib/matrix';
import { buildSettingsPatch, pickSettings, SETTINGS } from '../lib/settings';
import ItemMatrix from './ItemMatrix.vue';
import SyncDialog from './SyncDialog.vue';

const { reference, snapshots, requireToken } = useRepos();

const identity = (value: unknown): unknown => value;

const { rows, loadedRepos, visibleRepos, hiddenRepos, dialog, dialogRow, open, refreshChanged } =
  useMatrix<unknown>(
    'repository',
    (snapshot) => {
      const repository = snapshot.repository.data;
      if (repository === undefined) {
        return null;
      }
      const items = new Map<string, unknown>();
      for (const setting of SETTINGS) {
        const value = getPath(repository, setting.path);
        if (value !== undefined) {
          items.set(setting.path, value);
        }
      }
      return items;
    },
    identity,
  );

const definitionOf = (row: MatrixRow<unknown>): (typeof SETTINGS)[number] | undefined =>
  SETTINGS.find((s) => s.path === row.key);

function settingLabel(path: string): string {
  return SETTINGS.find((s) => s.path === path)?.label ?? path;
}

const dialogLabel = computed(() => (dialog.value === null ? '' : settingLabel(dialog.value.key)));

const sortedRows = computed(() => {
  const order = new Map(SETTINGS.map((s, index) => [s.path, index]));
  return rows.value.toSorted((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
});

function repositoryOf(repo: string): Repository {
  const repository = snapshots.value[repo]?.repository.data;
  if (!repository) {
    throw new Error(`Settings of ${repo} are not loaded.`);
  }
  return repository;
}

async function patchFrom(sourceRepo: string, targetRepo: string, paths: string[]): Promise<void> {
  const patch = buildSettingsPatch(repositoryOf(sourceRepo), paths);
  if (Object.keys(patch).length === 0) {
    throw new Error('Nothing to change.');
  }
  await updateRepository(requireToken(targetRepo), targetRepo, patch);
}

async function applyOne({ sourceRepo, targetRepo }: ApplyContext<unknown>): Promise<void> {
  if (dialog.value) {
    await patchFrom(sourceRepo, targetRepo, [dialog.value.key]);
  }
}

// "Sync all settings" compares every syncable setting at once.
const allDialog = ref<{ initialTargets: string[] } | null>(null);
const allValues = computed(() => {
  const result: Record<string, Record<string, unknown> | undefined> = {};
  for (const repo of loadedRepos.value) {
    const repository = snapshots.value[repo]?.repository.data;
    result[repo] = repository ? pickSettings(repository) : undefined;
  }
  return result;
});

function openAll(): void {
  const source = reference.value ? allValues.value[reference.value] : undefined;
  allDialog.value = {
    initialTargets: loadedRepos.value.filter(
      (r) => r !== reference.value && diff(source, allValues.value[r]).length > 0,
    ),
  };
}

async function applyAll({
  sourceRepo,
  source,
  targetRepo,
  target,
}: ApplyContext<Record<string, unknown> | undefined>): Promise<void> {
  const paths = diff(source, target)
    .filter((entry) => entry.reference !== undefined)
    .map((entry) => entry.path);
  await patchFrom(sourceRepo, targetRepo, paths);
}

const STATUS_CELL: Partial<Record<CellStatus, string>> = {
  different: 'bg-amber-100 text-amber-900 dark:(bg-amber-950 text-amber-200)',
  missing: 'bg-red-50 text-red-800 dark:(bg-red-950 text-red-300)',
};

function display(value: unknown): { icon?: string; text?: string } {
  if (value === true) {
    return { icon: 'i-lucide-check text-emerald-600 dark:text-emerald-400' };
  }
  if (value === false) {
    return { icon: 'i-lucide-x text-zinc-400' };
  }
  if (value === undefined || value === null) {
    return { text: '—' };
  }
  return { text: String(value) };
}
</script>

<template>
  <div class="space-y-4">
    <ItemMatrix
      :repos="visibleRepos"
      :hidden-repos="hiddenRepos"
      :describe="formatValue"
      :reference="reference"
      :rows="sortedRows"
      :group-of="(row) => definitionOf(row)?.section ?? ''"
      :is-readonly="(row) => definitionOf(row)?.readonly === true"
      @open="open"
    >
      <template #description>
        <span class="mr-2">
          Values differing from the reference are highlighted. Review a single setting with its row
          button, or all settings at once:
        </span>
        <button
          class="btn btn-sm btn-primary"
          type="button"
          :disabled="loadedRepos.length < 2"
          @click="openAll"
        >
          <span class="i-lucide-list-checks" /> Review all settings…
        </button>
      </template>
      <template #label="{ row }">
        <div class="text-sm">{{ definitionOf(row)?.label ?? row.key }}</div>
      </template>
      <template #cell="{ row, repo, compact }">
        <span
          v-if="row.statuses[repo] === 'error' || row.statuses[repo] === 'unknown'"
          :class="
            row.statuses[repo] === 'error'
              ? 'i-lucide-triangle-alert text-red-600 dark:text-red-400'
              : 'i-lucide-circle-help text-zinc-400'
          "
        />
        <span
          v-else
          class="inline-flex min-h-6 min-w-6 items-center justify-center rounded px-1 text-xs"
          :class="STATUS_CELL[row.statuses[repo] ?? 'unknown'] ?? ''"
        >
          <span v-if="display(row.values[repo]).icon" :class="display(row.values[repo]).icon" />
          <span
            v-else-if="compact"
            :class="
              row.statuses[repo] === 'same' || row.statuses[repo] === 'reference'
                ? 'i-lucide-equal'
                : 'i-lucide-equal-not'
            "
          />
          <template v-else>{{ display(row.values[repo]).text }}</template>
        </span>
      </template>
    </ItemMatrix>

    <SyncDialog
      v-if="dialog"
      :title="`Setting: ${dialogLabel}`"
      :repos="loadedRepos"
      :values="dialogRow?.values ?? {}"
      :initial-source="dialog.initialSource"
      :initial-targets="dialog.initialTargets"
      :comparable="identity"
      :readonly="dialogRow ? definitionOf(dialogRow)?.readonly === true : false"
      readonly-reason="This value is shown for information only."
      :can-create="false"
      :path-label="() => dialogLabel"
      :apply="applyOne"
      @changed="refreshChanged"
      @close="dialog = null"
    />

    <SyncDialog
      v-if="allDialog"
      title="All settings"
      :repos="loadedRepos"
      :values="allValues"
      :initial-source="reference"
      :initial-targets="allDialog.initialTargets"
      :comparable="identity"
      :can-create="false"
      :path-label="settingLabel"
      :apply="applyAll"
      @changed="refreshChanged"
      @close="allDialog = null"
    />
  </div>
</template>
