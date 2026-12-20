/* oxlint-disable typescript/prefer-readonly-parameter-types -- generic item types can not be proven readonly */
import type { DiffEntry } from './compare';
import { diff } from './compare';

export type CellStatus =
  /** The reference repository has the item. */
  | 'reference'
  /** Same as in the reference repository. */
  | 'same'
  /** Present in both, but different. */
  | 'different'
  /** Present in the reference repository but not in this one. */
  | 'missing'
  /** Present in this repository but not in the reference repository. */
  | 'extra'
  /** Present here, but there is no loaded reference to compare with. */
  | 'present'
  /** Neither here nor in the reference repository. */
  | 'absent'
  /** Loading this repository's data failed. */
  | 'error'
  /** This repository's data was not loaded yet. */
  | 'unknown';

export type SectionItems<T> =
  | { readonly state: 'ok'; readonly items: ReadonlyMap<string, T> }
  | { readonly state: 'error'; readonly error: string }
  | { readonly state: 'unknown' };

export interface MatrixRow<T> {
  readonly key: string;
  readonly values: Readonly<Record<string, T | undefined>>;
  readonly statuses: Readonly<Record<string, CellStatus>>;
  readonly diffs: Readonly<Record<string, ReadonlyArray<DiffEntry>>>;
  readonly errors: Readonly<Record<string, string>>;
}

interface Cell<T> {
  readonly status: CellStatus;
  readonly value?: T;
  readonly diff?: ReadonlyArray<DiffEntry>;
  readonly error?: string;
}

interface CellContext<T> {
  readonly isReference: boolean;
  /** `null` when the reference repository's section is not loaded. */
  readonly referenceItems: ReadonlyMap<string, T> | null;
  readonly comparable: (value: T) => unknown;
}

function cellFor<T>(
  key: string,
  section: SectionItems<T> | undefined,
  context: CellContext<T>,
): Cell<T> {
  if (section === undefined || section.state === 'unknown') {
    return { status: 'unknown' };
  }
  if (section.state === 'error') {
    return { status: 'error', error: section.error };
  }
  const value = section.items.get(key);
  const referenceValue = context.referenceItems?.get(key);
  if (context.isReference) {
    return { status: value === undefined ? 'absent' : 'reference', value };
  }
  if (context.referenceItems === null) {
    return { status: value === undefined ? 'absent' : 'present', value };
  }
  if (referenceValue === undefined) {
    return { status: value === undefined ? 'absent' : 'extra', value };
  }
  if (value === undefined) {
    return { status: 'missing', diff: diff(context.comparable(referenceValue)) };
  }
  const entries = diff(context.comparable(referenceValue), context.comparable(value));
  return { status: entries.length === 0 ? 'same' : 'different', value, diff: entries };
}

export function buildRows<T>(
  repos: ReadonlyArray<string>,
  reference: string | null,
  sections: Readonly<Record<string, SectionItems<T>>>,
  comparable: (value: T) => unknown,
): Array<MatrixRow<T>> {
  const keys = new Set<string>();
  for (const repo of repos) {
    const section = sections[repo];
    if (section?.state === 'ok') {
      for (const key of section.items.keys()) {
        keys.add(key);
      }
    }
  }

  const referenceSection = reference === null ? undefined : sections[reference];
  const referenceItems = referenceSection?.state === 'ok' ? referenceSection.items : null;

  return [...keys]
    .toSorted((a, b) => a.localeCompare(b))
    .map((key) => {
      const values: Record<string, T | undefined> = {};
      const statuses: Record<string, CellStatus> = {};
      const diffs: Record<string, ReadonlyArray<DiffEntry>> = {};
      const errors: Record<string, string> = {};
      for (const repo of repos) {
        const cell = cellFor(key, sections[repo], {
          isReference: repo === reference,
          referenceItems,
          comparable,
        });
        statuses[repo] = cell.status;
        if (cell.status !== 'unknown' && cell.status !== 'error') {
          values[repo] = cell.value;
        }
        if (cell.diff !== undefined) {
          diffs[repo] = cell.diff;
        }
        if (cell.error !== undefined) {
          errors[repo] = cell.error;
        }
      }
      return { key, values, statuses, diffs, errors };
    });
}

export const STATUS_META: Readonly<
  Record<CellStatus, { readonly icon: string; readonly label: string }>
> = {
  reference: { icon: 'i-lucide-star text-amber-500', label: 'Reference' },
  same: { icon: 'i-lucide-circle-check text-emerald-600 dark:text-emerald-400', label: 'In sync' },
  different: {
    icon: 'i-lucide-circle-alert text-amber-600 dark:text-amber-400',
    label: 'Different',
  },
  missing: { icon: 'i-lucide-circle-x text-red-600 dark:text-red-400', label: 'Missing' },
  extra: { icon: 'i-lucide-circle-plus text-sky-600 dark:text-sky-400', label: 'Only here' },
  present: { icon: 'i-lucide-circle-dot text-zinc-500', label: 'Present' },
  absent: { icon: 'i-lucide-minus text-zinc-300 dark:text-zinc-600', label: 'Not present' },
  error: { icon: 'i-lucide-triangle-alert text-red-600 dark:text-red-400', label: 'Error' },
  unknown: { icon: 'i-lucide-circle-help text-zinc-400', label: 'Not loaded' },
};

export interface ApplyContext<T> {
  readonly sourceRepo: string;
  readonly source: T;
  readonly targetRepo: string;
  readonly target: T | undefined;
  /** Webhook secret entered in the dialog (empty when not applicable). */
  readonly secret: string;
}
