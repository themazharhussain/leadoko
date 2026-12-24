'use client';

import { createContext, type ReactNode, useContext } from 'react';
import { useLaunchSimulation } from '../../hooks/useLaunchSimulation';

type LaunchState = ReturnType<typeof useLaunchSimulation>;

const LaunchContext = createContext<LaunchState | null>(null);

/** Shares the launch preview between the hero form and the example prompts further down. */
export default function LaunchProvider({ children }: { children: ReactNode }) {
  const simulation = useLaunchSimulation();

  return <LaunchContext value={simulation}>{children}</LaunchContext>;
}

export function useLaunch(): LaunchState {
  const state = useContext(LaunchContext);
  if (!state) throw new Error('useLaunch must be used inside <LaunchProvider>');

  return state;
}

export const LAUNCH_FORM_ID = 'launch';
