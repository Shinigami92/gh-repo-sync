/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM drag events are mutable by design */
import type { Ref } from 'vue';
import { ref } from 'vue';

export type DropSide = 'before' | 'after';

export interface Reorder {
  /** The item being dragged, if any. */
  dragged: Ref<string | null>;
  /** Where the dragged item would be dropped. */
  dropTarget: Ref<{ item: string; side: DropSide } | null>;
  start: (event: DragEvent, item: string) => void;
  over: (event: DragEvent, item: string) => void;
  drop: (event: DragEvent) => void;
  end: () => void;
  sideOf: (item: string) => DropSide | null;
}

/** Which half of the hovered element the pointer is over. */
function sideAt(event: DragEvent, axis: 'x' | 'y'): DropSide | null {
  if (!(event.currentTarget instanceof HTMLElement)) {
    return null;
  }
  const rect = event.currentTarget.getBoundingClientRect();
  const after =
    axis === 'y'
      ? event.clientY > rect.top + rect.height / 2
      : event.clientX > rect.left + rect.width / 2;
  return after ? 'after' : 'before';
}

function prepareDrop(event: DragEvent): void {
  event.preventDefault();
  if (event.dataTransfer !== null) {
    event.dataTransfer.dropEffect = 'move';
  }
}

/** Index in the list without `item` at which `item` is inserted. */
function dropIndex(
  items: ReadonlyArray<string>,
  item: string,
  target: string,
  side: DropSide,
): number {
  return items.filter((i) => i !== item).indexOf(target) + (side === 'after' ? 1 : 0);
}

/**
 * Native drag and drop reordering for a list of string ids, e.g. table rows
 * (`axis: 'y'`) or columns (`axis: 'x'`).
 */
export function useReorder(
  items: () => ReadonlyArray<string>,
  place: (item: string, index: number) => void,
  axis: 'x' | 'y',
): Reorder {
  const dragged = ref<string | null>(null);
  const dropTarget = ref<{ item: string; side: DropSide } | null>(null);

  function end(): void {
    dragged.value = null;
    dropTarget.value = null;
  }

  function start(event: DragEvent, item: string): void {
    dragged.value = item;
    if (event.dataTransfer !== null) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', item);
    }
  }

  function over(event: DragEvent, item: string): void {
    if (dragged.value === null) {
      return;
    }
    prepareDrop(event);
    const side = sideAt(event, axis);
    if (side !== null) {
      dropTarget.value = { item, side };
    }
  }

  function drop(event: DragEvent): void {
    event.preventDefault();
    const item = dragged.value;
    const target = dropTarget.value;
    if (item !== null && target !== null && target.item !== item) {
      place(item, dropIndex(items(), item, target.item, target.side));
    }
    end();
  }

  function sideOf(item: string): DropSide | null {
    return dragged.value !== null && dragged.value !== item && dropTarget.value?.item === item
      ? dropTarget.value.side
      : null;
  }

  return { dragged, dropTarget, start, over, drop, end, sideOf };
}
