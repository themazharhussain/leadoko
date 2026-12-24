'use client';

import { createContext, useContext } from 'react';

/** What the launch preview can ask of the kite while it "runs" a search. */
export type KiteControls = {
  setLift: (pixels: number) => void;
  burst: (seconds: number) => void;
  deliver: (onLand: () => void) => void;
};

const NO_KITE: KiteControls = {
  setLift: () => {},
  burst: () => {},
  deliver: (onLand) => onLand(),
};

export const KiteContext = createContext<KiteControls>(NO_KITE);

export function useKite(): KiteControls {
  return useContext(KiteContext);
}
