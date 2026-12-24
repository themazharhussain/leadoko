'use client';

import { useState } from 'react';
import type { ListFilters } from '../utils/paging';

/** What a bulk action acts on: the ticked ids, or every row matching the filter (never a list of every id). */
export type SelectionTarget = { ids: string[] } | { filter: ListFilters };

type SelectionState = { key: string; ids: Set<string>; allMatching: boolean };

export type PageTickState = 'all' | 'some' | 'none';

/**
 * Ticks on a paged list. Ticks clear themselves when the filter changes, so an
 * action can never reach rows that are no longer shown.
 */
export function useSelection(filter: ListFilters) {
  const key = JSON.stringify(filter);
  const [state, setState] = useState<SelectionState>({ key, ids: new Set(), allMatching: false });
  const current = state.key === key ? state : { key, ids: new Set<string>(), allMatching: false };

  const update = (ids: Set<string>, allMatching = false) => setState({ key, ids, allMatching });

  const isSelected = (id: string) => current.allMatching || current.ids.has(id);

  return {
    count: current.ids.size,
    allMatching: current.allMatching,
    any: current.allMatching || current.ids.size > 0,
    isSelected,
    toggle: (id: string) => {
      const ids = new Set(current.ids);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      update(ids);
    },
    pageState: (pageIds: string[]): PageTickState => {
      const ticked = pageIds.filter(isSelected).length;
      return ticked === 0 ? 'none' : ticked === pageIds.length ? 'all' : 'some';
    },
    setPage: (pageIds: string[], on: boolean) => {
      const ids = new Set(current.ids);
      for (const id of pageIds) {
        if (on) ids.add(id);
        else ids.delete(id);
      }
      update(ids);
    },
    selectAllMatching: () => update(current.ids, true),
    clear: () => update(new Set()),
    target: (): SelectionTarget => (current.allMatching ? { filter } : { ids: [...current.ids] }),
  };
}

export type Selection = ReturnType<typeof useSelection>;
