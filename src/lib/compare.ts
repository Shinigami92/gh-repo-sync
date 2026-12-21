export interface DiffEntry {
  readonly path: string;
  readonly reference: unknown;
  readonly target: unknown;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Bring a value into a canonical form for comparisons: object keys are sorted,
 * `undefined` entries are dropped and arrays are sorted, because every list the
 * GitHub API returns for webhooks and rulesets is a set without meaningful order.
 */
export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .map((item) => canonicalize(item))
      .toSorted((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value).toSorted()) {
      if (value[key] !== undefined) {
        result[key] = canonicalize(value[key]);
      }
    }
    return result;
  }
  return value;
}

/** Fields that identify an element in a list of objects, in order of preference. */
const IDENTITY_FIELDS = ['context', 'name', 'path', 'tool', 'ref', 'id'] as const;

function isPrimitive(value: unknown): value is string | number | boolean | null {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

/** The field that uniquely identifies every element of a list of objects, if there is one. */
function identityField(items: ReadonlyArray<unknown>): string | null {
  return (
    IDENTITY_FIELDS.find((field) => {
      const ids = items.map((item) => (isPlainObject(item) ? item[field] : undefined));
      return ids.every((id) => isPrimitive(id) && id !== null) && new Set(ids).size === ids.length;
    }) ?? null
  );
}

/**
 * Flatten a value into a map of `a.b[x].c` style paths to leaf values.
 *
 * Lists are treated as sets so that differences read naturally: a list of
 * primitives becomes `list[value] = true`, a list of objects with an identifying
 * field (e.g. status checks by `context`) becomes `list[context] = true` plus
 * `list[context].field = …`.
 * Other lists fall back to positional `list[0]` paths.
 */
export function flatten(value: unknown): Map<string, unknown> {
  const out = new Map<string, unknown>();
  const walk = (current: unknown, prefix: string): void => {
    if (current === undefined) {
      return;
    }
    if (Array.isArray(current)) {
      if (current.length === 0) {
        out.set(prefix, []);
        return;
      }
      if (current.every((item) => isPrimitive(item))) {
        for (const item of current) {
          out.set(`${prefix}[${String(item)}]`, true);
        }
        return;
      }
      const field = identityField(current);
      for (const [index, item] of current.entries()) {
        if (field !== null && isPlainObject(item)) {
          const { [field]: id, ...rest } = item;
          const path = `${prefix}[${String(id)}]`;
          // Membership marker, so a missing element reads as one difference.
          out.set(path, true);
          walk(rest, path);
        } else {
          walk(item, `${prefix}[${index}]`);
        }
      }
      return;
    }
    if (isPlainObject(current)) {
      const keys = Object.keys(current);
      if (keys.length === 0) {
        out.set(prefix, {});
      }
      for (const key of keys) {
        walk(current[key], prefix === '' ? key : `${prefix}.${key}`);
      }
      return;
    }
    out.set(prefix, current);
  };
  walk(value, '');
  return out;
}

/**
 * Compare two values path by path. Both are canonicalized first.
 * Without a target every path of the reference is reported as missing.
 */
export function diff(reference: unknown, target?: unknown): DiffEntry[] {
  const left = flatten(canonicalize(reference));
  const right = flatten(canonicalize(target));
  const paths = new Set([...left.keys(), ...right.keys()]);
  const entries: DiffEntry[] = [];
  for (const path of [...paths].toSorted()) {
    const a = left.get(path);
    const b = right.get(path);
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      entries.push({ path, reference: a, target: b });
    }
  }
  return entries;
}

export function formatValue(value: unknown): string {
  if (value === undefined) {
    return '—';
  }
  if (typeof value === 'string') {
    return value;
  }
  return JSON.stringify(value);
}

export function getPath(source: unknown, path: string): unknown {
  let current: unknown = source;
  for (const segment of path.split('.')) {
    if (!isPlainObject(current)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

/** Return a copy of `target` with the value at the dot separated `path` replaced. */
export function withPath(
  target: Readonly<Record<string, unknown>>,
  path: string,
  value: unknown,
): Record<string, unknown> {
  const [head, ...rest] = path.split('.');
  if (head === undefined) {
    return { ...target };
  }
  if (rest.length === 0) {
    return { ...target, [head]: value };
  }
  const child = target[head];
  return { ...target, [head]: withPath(isPlainObject(child) ? child : {}, rest.join('.'), value) };
}

export function ownerOf(repo: string): string {
  return repo.split('/')[0] ?? '';
}
