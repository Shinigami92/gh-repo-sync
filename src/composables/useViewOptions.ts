import type { Ref } from 'vue';
import { ref, watch } from 'vue';
import { parseJson } from '../lib/json';

const STORAGE_KEY = 'gh-repo-sync:view';

interface ViewOptions {
  /** Case-insensitive filter on `owner/repo` for the matrix columns. */
  filter: string;
  /** Only show rows and repositories that differ from the reference. */
  onlyDifferences: boolean;
  /** Narrow columns with vertical headers and status icons instead of values. */
  compact: boolean;
}

const DEFAULTS: ViewOptions = { filter: '', onlyDifferences: false, compact: false };

function load(): ViewOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? DEFAULTS : { ...DEFAULTS, ...parseJson<Partial<ViewOptions>>(raw) };
  } catch {
    return DEFAULTS;
  }
}

const options = ref<ViewOptions>(load());
watch(
  options,
  (value) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  },
  { deep: true },
);

/** Matrix view options shared by all comparison tabs and kept across reloads. */
export function useViewOptions(): Ref<ViewOptions> {
  return options;
}

/** Whether `repo` matches a filter: space separated terms, all must match. */
export function matchesFilter(repo: string, filter: string): boolean {
  const lower = repo.toLowerCase();
  return filter
    .toLowerCase()
    .split(/\s+/u)
    .filter((term) => term !== '')
    .every((term) => lower.includes(term));
}
