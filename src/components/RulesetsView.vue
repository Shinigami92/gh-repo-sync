<script setup lang="ts">
import { computed } from 'vue';
import { useMatrix } from '../composables/useMatrix';
import { useRepos } from '../composables/useRepos';
import type { Ruleset } from '../lib/github';
import { createRuleset, deleteRuleset, updateRuleset } from '../lib/github';
import type { ApplyContext, MatrixRow } from '../lib/matrix';
import {
  isRepositoryRuleset,
  rulesetComparable,
  rulesetInput,
  rulesetKey,
  rulesetWarnings,
} from '../lib/rulesets';
import ItemMatrix from './ItemMatrix.vue';
import SyncDialog from './SyncDialog.vue';

const { reference, requireToken } = useRepos();

const { rows, loadedRepos, visibleRepos, hiddenRepos, dialog, dialogRow, open, refreshChanged } =
  useMatrix<Ruleset>(
    'rulesets',
    (snapshot) =>
      snapshot.rulesets.data === undefined
        ? null
        : new Map(snapshot.rulesets.data.map((r) => [rulesetKey(r), r])),
    rulesetComparable,
  );

function anyValue(row: MatrixRow<Ruleset>): Ruleset | undefined {
  return Object.values(row.values).find((v) => v !== undefined);
}

function isInherited(row: MatrixRow<Ruleset>): boolean {
  return !row.key.startsWith('repo:');
}

function groupOf(row: MatrixRow<Ruleset>): string {
  return isInherited(row) ? 'Inherited rulesets' : 'Repository rulesets';
}

const sortedRows = computed(() =>
  rows.value.toSorted((a, b) => Number(isInherited(a)) - Number(isInherited(b))),
);

const dialogInherited = computed(() =>
  dialog.value ? !dialog.value.key.startsWith('repo:') : false,
);

async function apply({ source, targetRepo, target }: ApplyContext<Ruleset>): Promise<void> {
  const token = requireToken(targetRepo);
  const input = rulesetInput(source);
  await (target
    ? updateRuleset(token, targetRepo, target.id, input)
    : createRuleset(token, targetRepo, input));
}

async function remove(repo: string, ruleset: Ruleset): Promise<void> {
  if (!isRepositoryRuleset(ruleset)) {
    throw new Error('Inherited rulesets can only be changed where they are defined.');
  }
  await deleteRuleset(requireToken(repo), repo, ruleset.id);
}

const ENFORCEMENT_CLASS: Readonly<Record<string, string>> = {
  active: 'bg-emerald-100 text-emerald-800 dark:(bg-emerald-950 text-emerald-300)',
  evaluate: 'bg-sky-100 text-sky-800 dark:(bg-sky-950 text-sky-300)',
  disabled: 'bg-zinc-100 text-zinc-600 dark:(bg-zinc-800 text-zinc-400)',
};
</script>

<template>
  <div class="space-y-4">
    <ItemMatrix
      :repos="visibleRepos"
      :hidden-repos="hiddenRepos"
      :reference="reference"
      :rows="sortedRows"
      :group-of="groupOf"
      :is-readonly="isInherited"
      empty-text="None of the fetched repositories has a ruleset."
      @open="open"
    >
      <template #description>
        Repository rulesets are matched by name. Rulesets inherited from an organization or
        enterprise are shown for comparison but can only be changed where they are defined.
      </template>
      <template #label="{ row }">
        <div class="flex min-w-0 items-center gap-2">
          <span class="truncate font-medium">{{ anyValue(row)?.name ?? row.key }}</span>
          <span
            v-if="anyValue(row)?.target"
            class="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800"
            >{{ anyValue(row)?.target }}</span
          >
          <span
            v-if="anyValue(row)"
            class="rounded px-1.5 py-0.5 text-xs"
            :class="
              ENFORCEMENT_CLASS[anyValue(row)?.enforcement ?? ''] ?? ENFORCEMENT_CLASS.disabled
            "
            >{{ anyValue(row)?.enforcement }}</span
          >
          <span v-if="isInherited(row)" class="muted truncate text-xs">
            from {{ anyValue(row)?.source }}
          </span>
        </div>
      </template>
    </ItemMatrix>

    <SyncDialog
      v-if="dialog"
      :title="`Ruleset: ${dialogRow ? (anyValue(dialogRow)?.name ?? dialog.key) : dialog.key}`"
      :repos="loadedRepos"
      :values="dialogRow?.values ?? {}"
      :initial-source="dialog.initialSource"
      :initial-targets="dialog.initialTargets"
      :comparable="rulesetComparable"
      :readonly="dialogInherited"
      readonly-reason="This ruleset is inherited and can only be changed where it is defined."
      :warnings="rulesetWarnings"
      :apply="apply"
      :remove="remove"
      @changed="refreshChanged"
      @close="dialog = null"
    >
      <template #details="{ source, sourceRepo }">
        <details class="text-sm">
          <summary class="cursor-pointer font-medium">Ruleset JSON from {{ sourceRepo }}</summary>
          <pre
            class="mt-2 max-h-80 overflow-auto rounded-md bg-zinc-100 p-3 text-xs dark:bg-zinc-950"
            >{{ JSON.stringify(rulesetInput(source), null, 2) }}</pre>
        </details>
      </template>
    </SyncDialog>
  </div>
</template>
