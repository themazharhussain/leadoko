import type { AppConfig } from '../config/config.js';

/** One emergency switch as the engine reads it from its settings file. */
export type AdminControl = { key: ControlKey; title: string; what: string; on: boolean };

// The switches staff ask about first. Each is an environment setting read at boot (libs/application-generic/src/config/config.ts), so the
// list says what is set right now; changing one means editing .env on the server and restarting the engine.
const CONTROLS = {
  SENDING_DISABLED: {
    title: 'Stop all sending',
    what: 'Stops every warm-up and campaign email for every customer. Reading replies carries on.',
  },
  PAID_CALLS_DISABLED: {
    title: 'Stop paid lookups',
    what: 'No calls to Hunter, MillionVerifier or Claude. Briefs keep their waiting lists but nothing new is found.',
  },
  HUNTER_CREDITS_DISABLED: {
    title: 'Stop Hunter credits',
    what: 'No paid Hunter searches. Free business lookups and people we already have still work.',
  },
  WARMUP_LIBRARY_TOP_UP: {
    title: 'Library top-up',
    what: 'Claude keeps the warm-up conversation library topped up. Costs money while on.',
  },
} as const;

export type ControlKey = keyof typeof CONTROLS;

export function listControls(config: Pick<AppConfig, ControlKey>): AdminControl[] {
  return (Object.keys(CONTROLS) as ControlKey[]).map((key) => ({ key, ...CONTROLS[key], on: config[key] }));
}

export function isControlKey(key: string): key is ControlKey {
  return key in CONTROLS;
}
