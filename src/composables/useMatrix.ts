/* oxlint-disable typescript/prefer-readonly-parameter-types -- generic item types can not be proven readonly */
import type { ComputedRef, Ref } from 'vue';
import { computed, ref } from 'vue';
import type { MatrixRow, SectionItems } from '../lib/matrix';
import { buildRows } from '../lib/matrix';
import type { RepoSnapshot, SectionName } from './useRepos';
import { useRepos } from './useRepos';

export interface DialogState {
  key: string;
  initialSource: string | null;
  initialTargets: string[];
}

export interface Matrix<T> {
  rows: ComputedRef<Array<MatrixRow<T>>>;
  /** Repositories whose section is loaded without errors. */
  loadedRepos: ComputedRef<string[]>;
  /** Repositories shown as columns: everything that was fetched (including errors). */
  visibleRepos: ComputedRef<string[]>;
  /** Repositories hidden because they were never fetched (e.g. no token). */
  hiddenRepos: ComputedRef<string[]>;
  dialog: Ref<DialogState | null>;
  dialogRow: ComputedRef<MatrixRow<T> | undefined>;
  open: (row: MatrixRow<T>, repo: string | null) => void;
  refreshChanged: (repos: ReadonlyArray<string>) => void;
}

function sectionItems<T>(
  repos: ReadonlyArray<string>,
  snapshots: Readonly<Record<string, RepoSnapshot>>,
  section: SectionName,
  itemsOf: (snapshot: RepoSnapshot, repo: string) => ReadonlyMap<string, T> | null,
): Record<string, SectionItems<T>> {
  const result: Record<string, SectionItems<T>> = {};
  for (const repo of repos) {
    const snapshot = snapshots[repo];
    const error = snapshot?.[section].error;
    const items = snapshot === undefined ? null : itemsOf(snapshot, repo);
    if (error === undefined) {
      result[repo] = items === null ? { state: 'unknown' } : { state: 'ok', items };
    } else {
      result[repo] = { state: 'error', error };
    }
  }
  return result;
}

/**
 * Shared state for a comparison view: builds the matrix rows for one snapshot
 * section and tracks the sync dialog.
 */
export function useMatrix<T>(
  section: SectionName,
  itemsOf: (snapshot: RepoSnapshot, repo: string) => ReadonlyMap<string, T> | null,
  comparable: (value: T) => unknown,
): Matrix<T> {
  const { repos, reference, snapshots, refreshRepo } = useRepos();

  const sections = computed(() => sectionItems(repos.value, snapshots.value, section, itemsOf));

  const visibleRepos = computed(() =>
    repos.value.filter((r) => sections.value[r]?.state !== 'unknown'),
  );
  const hiddenRepos = computed(() => repos.value.filter((r) => !visibleRepos.value.includes(r)));
  const rows = computed(() =>
    buildRows(visibleRepos.value, reference.value, sections.value, comparable),
  );
  const loadedRepos = computed(() => repos.value.filter((r) => sections.value[r]?.state === 'ok'));

  const dialog = ref<DialogState | null>(null);
  const dialogRow = computed(() => rows.value.find((r) => r.key === dialog.value?.key));

  function open(row: MatrixRow<T>, repo: string | null): void {
    const ref_ = reference.value;
    const source = ref_ !== null && row.values[ref_] !== undefined ? ref_ : repo;
    const outOfSync = Object.entries(row.statuses)
      .filter(([, status]) => status === 'different' || status === 'missing')
      .map(([r]) => r);
    dialog.value = {
      key: row.key,
      initialSource: source,
      initialTargets: repo !== null && repo !== source ? [repo] : outOfSync,
    };
  }

  function refreshChanged(changed: ReadonlyArray<string>): void {
    for (const repo of changed) {
      void refreshRepo(repo, [section]);
    }
  }

  return { rows, loadedRepos, visibleRepos, hiddenRepos, dialog, dialogRow, open, refreshChanged };
}
