'use client';

import { createContext, useContext } from 'react';

type FieldState = { id: string; error?: string; describedBy: string[] };

export const FieldContext = createContext<FieldState | null>(null);

/**
 * What a text control inherits from the `Field` around it: red border and `aria-invalid` while the field has an
 * error, and `aria-describedby` pointing at its error and hint. Only applies to the control whose id is the Field's.
 */
export function useFieldControl(id: string | undefined, invalid: boolean, describedBy: string | undefined) {
  const field = useContext(FieldContext);
  const mine = field !== null && id === field.id;
  const ids = [describedBy, ...(mine ? field.describedBy : [])].filter(Boolean).join(' ');

  return {
    invalid: invalid || (mine && Boolean(field.error)),
    'aria-describedby': ids || undefined,
  };
}
