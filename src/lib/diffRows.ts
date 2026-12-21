/* oxlint-disable typescript/prefer-readonly-parameter-types -- diff rows are plain data built here */
import type { DiffEntry } from './compare';

/**
 * Display rows for a diff (see `diff`): list membership differences and
 * one-sided groups of settings are collapsed, so a diff reads as a few lines
 * instead of one line per leaf value.
 */
export type DiffRow =
  | {
      readonly kind: 'value';
      readonly path: string;
      readonly source: unknown;
      readonly target: unknown;
    }
  | {
      /** A set-like list: entries only the source has are added, only the target has are removed. */
      readonly kind: 'set';
      readonly path: string;
      readonly added: string[];
      readonly removed: string[];
    }
  | {
      /** Several settings below `path` that only one side has. */
      readonly kind: 'group';
      readonly path: string;
      readonly side: 'source' | 'target';
      readonly entries: ReadonlyArray<DiffEntry>;
    };

/** `parent[member]` paths produced for set-like lists (see `flatten`). */
const MEMBER_PATTERN = /^(.*)\[([^\]]*)\]$/u;

type Side = 'source' | 'target' | 'both';

function sideOf(entry: DiffEntry): Side {
  if (entry.target === undefined) {
    return 'source';
  }
  return entry.reference === undefined ? 'target' : 'both';
}

function isBelow(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[`);
}

/** Prefixes of a path at every `.` or `[` outside of brackets, shallowest first. */
function prefixesOf(path: string): string[] {
  const prefixes: string[] = [];
  let depth = 0;
  for (let index = 0; index < path.length; index++) {
    const char = path.charAt(index);
    if (char === '[') {
      if (depth === 0 && index > 0) {
        prefixes.push(path.slice(0, index));
      }
      depth++;
    } else if (char === ']') {
      depth--;
    } else if (char === '.' && depth === 0) {
      prefixes.push(path.slice(0, index));
    }
  }
  return prefixes;
}

function isEmptyContainer(value: unknown): boolean {
  return (
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'object' && value !== null && Object.keys(value).length === 0)
  );
}

function depthOf(path: string): number {
  return prefixesOf(path).length;
}

/**
 * Group entries that only one side has below a common prefix, most specific
 * prefixes first (e.g. one rule that only the source has). A prefix whose
 * descendants already form a group is not grouped again, so unrelated
 * siblings (other rules) stay separate rows.
 */
function collapseGroups(entries: ReadonlyArray<DiffEntry>): Array<DiffRow | DiffEntry> {
  const prefixes = [...new Set(entries.flatMap((e) => prefixesOf(e.path)))].toSorted(
    (a, b) => depthOf(b) - depthOf(a),
  );
  const groups = new Map<string, { side: 'source' | 'target'; members: DiffEntry[] }>();
  const grouped = new Set<DiffEntry>();
  for (const prefix of prefixes) {
    const hasGroupBelow = [...groups.keys()].some((g) => g !== prefix && isBelow(g, prefix));
    const below = entries.filter((e) => isBelow(e.path, prefix));
    const free = below.filter((e) => !grouped.has(e));
    const side = free[0] === undefined ? 'both' : sideOf(free[0]);
    const onlyMembers = free.every((e) => e.path.match(MEMBER_PATTERN)?.[1] === prefix);
    if (
      hasGroupBelow ||
      side === 'both' ||
      free.length < 2 ||
      free.length !== below.length ||
      onlyMembers ||
      !free.every((e) => sideOf(e) === side)
    ) {
      continue;
    }
    groups.set(prefix, { side, members: free });
    for (const entry of free) {
      grouped.add(entry);
    }
  }
  const result: Array<DiffRow | DiffEntry> = [];
  const emitted = new Set<string>();
  for (const entry of entries) {
    const group = [...groups.entries()].find(([, g]) => g.members.includes(entry));
    if (group === undefined) {
      result.push(entry);
    } else if (!emitted.has(group[0])) {
      emitted.add(group[0]);
      result.push({
        kind: 'group',
        path: group[0],
        side: group[1].side,
        entries: group[1].members,
      });
    }
  }
  return result;
}

function isRow(item: DiffRow | DiffEntry): item is DiffRow {
  return 'kind' in item;
}

export function diffRows(entries: ReadonlyArray<DiffEntry>): DiffRow[] {
  // An empty `{}`/`[]` next to entries below it adds nothing.
  const meaningful = entries.filter(
    (e) =>
      !(
        sideOf(e) !== 'both' &&
        isEmptyContainer(e.reference ?? e.target) &&
        entries.some((other) => other !== e && isBelow(other.path, e.path))
      ),
  );
  // Fields of list elements that only one side has are covered by the membership row.
  const oneSidedMembers = meaningful
    .filter((e) => MEMBER_PATTERN.test(e.path) && sideOf(e) !== 'both')
    .map((e) => `${e.path}.`);
  const remaining = meaningful.filter((e) => !oneSidedMembers.some((p) => e.path.startsWith(p)));

  const rows: DiffRow[] = [];
  const sets = new Map<string, { added: string[]; removed: string[] }>();
  for (const item of collapseGroups(remaining)) {
    if (isRow(item)) {
      rows.push(item);
      continue;
    }
    const match = item.path.match(MEMBER_PATTERN);
    const side = sideOf(item);
    if (match === null || side === 'both') {
      rows.push({ kind: 'value', path: item.path, source: item.reference, target: item.target });
      continue;
    }
    const [, parent = '', member = ''] = match;
    let set = sets.get(parent);
    if (set === undefined) {
      set = { added: [], removed: [] };
      sets.set(parent, set);
      rows.push({ kind: 'set', path: parent, ...set });
    }
    (side === 'source' ? set.added : set.removed).push(member);
  }
  return rows;
}

/** The last segment of a path, e.g. `rules.pull_request` → `pull_request`. */
function shortPath(path: string, label?: (path: string) => string): string {
  const labelled = label?.(path);
  if (labelled !== undefined && labelled !== path) {
    return labelled;
  }
  const last = prefixesOf(path).at(-1);
  return last === undefined ? path : path.slice(last.length).replace(/^\./u, '');
}

/** One line summary like `events +1 −8 · active`. */
export function diffSummary(
  rows: ReadonlyArray<DiffRow>,
  label?: (path: string) => string,
  max = 3,
): string {
  const parts = rows.map((row) => {
    const name = row.path === '' ? 'value' : shortPath(row.path, label);
    if (row.kind === 'set') {
      return [
        name,
        row.added.length > 0 ? `+${row.added.length}` : '',
        row.removed.length > 0 ? `−${row.removed.length}` : '',
      ]
        .filter((part) => part !== '')
        .join(' ');
    }
    if (row.kind === 'group') {
      return `${name} ${row.side === 'source' ? '+' : '−'}${row.entries.length}`;
    }
    return name;
  });
  return parts.length > max
    ? `${parts.slice(0, max).join(' · ')} · +${parts.length - max} more`
    : parts.join(' · ');
}
