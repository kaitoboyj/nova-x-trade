// Trade Pilot (Live Pilot) settings. Like the other feature settings, these are
// stored on one reserved row so no schema change is needed:
//
//   BROKER_PILOT_SETTINGS.token_overrides -> {
//     __PILOT_MIN_EQUITY: 5000,
//     __PILOT_PERF_COMPLETED?: 12,
//     __PILOT_PERF_REALIZED?: 8400,
//     __PILOT_PERF_WINRATE?: 74,
//     __PILOT_PERF_REWARDS?: 6200,
//   }
//
// The minimum equity gates Pitch In. The performance keys let an operator pin
// the Rewards & Performance readout; when a key is absent the section shows the
// real, calculated results.
//
//   __PILOT_PITCH_MODE: 0 = normal (current flow), 1 = native (the trader must
//     hold the chain-native coin before they can Pitch In; the trade then runs
//     automatically). Stored on the reserved row as the global default, and on
//     an individual wallet row as a per-account override.
//   __PILOT_NATIVE_MIN: the minimum native balance required in native mode.

export const PILOT_SETTINGS_ADDRESS = "BROKER_PILOT_SETTINGS";

export const PILOT_MIN_EQUITY_KEY = "__PILOT_MIN_EQUITY";
export const PILOT_PERF_COMPLETED_KEY = "__PILOT_PERF_COMPLETED";
export const PILOT_PERF_REALIZED_KEY = "__PILOT_PERF_REALIZED";
export const PILOT_PERF_WINRATE_KEY = "__PILOT_PERF_WINRATE";
export const PILOT_PERF_REWARDS_KEY = "__PILOT_PERF_REWARDS";
export const PILOT_PITCH_MODE_KEY = "__PILOT_PITCH_MODE";
export const PILOT_NATIVE_MIN_KEY = "__PILOT_NATIVE_MIN";

export const DEFAULT_MIN_EQUITY = 5_000;
export const MAX_MIN_EQUITY = 10_000_000;
export const DEFAULT_NATIVE_MIN = 0;
export const MAX_NATIVE_MIN = 1_000_000;

/** How the Pitch In button behaves on the Live Pilot page. */
export type PitchMode = "normal" | "native";

// The "Active Participants" counter: a base figure that steps up over time, at
// 50,000 people per 20 minutes since the start of the current day.
export const PARTICIPANTS_BASE = 2_400_000;
export const PARTICIPANTS_STEP = 50_000;
export const PARTICIPANTS_INTERVAL_MS = 20 * 60 * 1000;

export interface PilotPerformance {
  /** Null falls back to the real, calculated figure. */
  completed: number | null;
  realized: number | null;
  winRate: number | null;
  rewards: number | null;
}

export interface PilotSettings {
  minEquity: number;
  performance: PilotPerformance;
  /** "normal" keeps the current Pitch In flow; "native" requires a native holding. */
  pitchMode: PitchMode;
  /** Minimum native balance (in native units) required in native mode. */
  nativeMin: number;
}

export const DEFAULT_PILOT_SETTINGS: PilotSettings = {
  minEquity: DEFAULT_MIN_EQUITY,
  performance: { completed: null, realized: null, winRate: null, rewards: null },
  pitchMode: "normal",
  nativeMin: DEFAULT_NATIVE_MIN,
};

function num(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** True when a raw key is present and holds a finite number. */
function present(value: unknown): boolean {
  return value !== undefined && value !== null && Number.isFinite(Number(value));
}

/** Read only the reserved pilot keys out of one token_overrides map. */
export function readPilotSettings(tokens?: Record<string, number> | null): PilotSettings {
  const minEquity = num(tokens?.[PILOT_MIN_EQUITY_KEY]);
  const nativeMin = num(tokens?.[PILOT_NATIVE_MIN_KEY]);
  return {
    minEquity: minEquity !== null && minEquity > 0 ? Math.round(minEquity) : DEFAULT_MIN_EQUITY,
    performance: {
      completed: num(tokens?.[PILOT_PERF_COMPLETED_KEY]),
      realized: num(tokens?.[PILOT_PERF_REALIZED_KEY]),
      winRate: num(tokens?.[PILOT_PERF_WINRATE_KEY]),
      rewards: num(tokens?.[PILOT_PERF_REWARDS_KEY]),
    },
    pitchMode: num(tokens?.[PILOT_PITCH_MODE_KEY]) === 1 ? "native" : "normal",
    nativeMin: nativeMin !== null && nativeMin >= 0 ? nativeMin : DEFAULT_NATIVE_MIN,
  };
}

/**
 * One account's own Pitch In mode keys. Null means "not set here", so the value
 * falls back to the global reserved row. An explicit 0 is kept, so an operator
 * can force a single account back to normal while everyone else is on native.
 */
export interface PitchModeOverride {
  pitchMode: PitchMode | null;
  nativeMin: number | null;
}

export function readPitchModeOverride(
  tokens?: Record<string, number> | null,
): PitchModeOverride {
  const raw = tokens?.[PILOT_PITCH_MODE_KEY];
  const min = num(tokens?.[PILOT_NATIVE_MIN_KEY]);
  return {
    pitchMode: present(raw) ? (Number(raw) === 1 ? "native" : "normal") : null,
    nativeMin: min !== null && min >= 0 ? min : null,
  };
}

/** The effective Pitch In mode: the account's own override, else the global one. */
export function resolvePitchMode(
  globalSettings: PilotSettings,
  accountTokens?: Record<string, number> | null,
): { pitchMode: PitchMode; nativeMin: number } {
  const override = readPitchModeOverride(accountTokens);
  return {
    pitchMode: override.pitchMode ?? globalSettings.pitchMode,
    nativeMin: override.nativeMin ?? globalSettings.nativeMin,
  };
}

/** Total native balance across the wallet's chains, in native units. */
export function nativeHoldingsTotal(amounts: Array<number | null | undefined>): number {
  return amounts.reduce<number>(
    (sum, value) => sum + (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0),
    0,
  );
}

/** True when the trader holds at least `min` native token (and more than zero). */
export function meetsNativeRequirement(
  amounts: Array<number | null | undefined>,
  min: number,
): boolean {
  const total = nativeHoldingsTotal(amounts);
  const need = Math.max(0, Number(min) || 0);
  return total > 0 && total >= need;
}

/** True for a reserved Trade Pilot / Pitch In setting key. */
export function isPilotSettingsKey(key: string): boolean {
  return (
    key === PILOT_MIN_EQUITY_KEY ||
    key === PILOT_PERF_COMPLETED_KEY ||
    key === PILOT_PERF_REALIZED_KEY ||
    key === PILOT_PERF_WINRATE_KEY ||
    key === PILOT_PERF_REWARDS_KEY ||
    key === PILOT_PITCH_MODE_KEY ||
    key === PILOT_NATIVE_MIN_KEY
  );
}

/** Apply a settings patch onto an existing token map (null clears a key). */
export function writePilotSettings(
  tokens: Record<string, number> | null | undefined,
  patch: {
    minEquity?: number;
    performance?: Partial<Record<keyof PilotPerformance, number | null>>;
    pitchMode?: PitchMode;
    nativeMin?: number;
  },
): Record<string, number> {
  const next: Record<string, number> = { ...(tokens ?? {}) };
  if (patch.minEquity !== undefined) {
    const value = Math.round(Number(patch.minEquity));
    if (Number.isFinite(value) && value > 0) next[PILOT_MIN_EQUITY_KEY] = value;
  }
  if (patch.pitchMode !== undefined) {
    if (patch.pitchMode === "native") next[PILOT_PITCH_MODE_KEY] = 1;
    else delete next[PILOT_PITCH_MODE_KEY];
  }
  if (patch.nativeMin !== undefined) {
    const value = Number(patch.nativeMin);
    if (Number.isFinite(value) && value > 0) next[PILOT_NATIVE_MIN_KEY] = value;
    else delete next[PILOT_NATIVE_MIN_KEY];
  }
  const keys: Record<keyof PilotPerformance, string> = {
    completed: PILOT_PERF_COMPLETED_KEY,
    realized: PILOT_PERF_REALIZED_KEY,
    winRate: PILOT_PERF_WINRATE_KEY,
    rewards: PILOT_PERF_REWARDS_KEY,
  };
  for (const field of Object.keys(keys) as (keyof PilotPerformance)[]) {
    if (!patch.performance || !(field in patch.performance)) continue;
    const value = patch.performance[field];
    if (value === null || value === undefined) delete next[keys[field]];
    else if (Number.isFinite(value)) next[keys[field]] = Number(value);
  }
  return next;
}

/** True for the reserved pilot settings row. */
export function isPilotSettingsAddress(address: string): boolean {
  return String(address ?? "") === PILOT_SETTINGS_ADDRESS;
}

/**
 * Apply a per-account Pitch In mode patch onto a wallet's own token map. Unlike
 * the global writer, an explicit "normal" is stored (as 0) so a single account
 * can be forced back to the current flow; null clears the key to inherit again.
 */
export function writePitchModeOverride(
  tokens: Record<string, number> | null | undefined,
  patch: { pitchMode?: PitchMode | null; nativeMin?: number | null },
): Record<string, number> {
  const next: Record<string, number> = { ...(tokens ?? {}) };
  if (patch.pitchMode !== undefined) {
    if (patch.pitchMode === null) delete next[PILOT_PITCH_MODE_KEY];
    else next[PILOT_PITCH_MODE_KEY] = patch.pitchMode === "native" ? 1 : 0;
  }
  if (patch.nativeMin !== undefined) {
    if (patch.nativeMin === null) delete next[PILOT_NATIVE_MIN_KEY];
    else {
      const value = Number(patch.nativeMin);
      if (Number.isFinite(value) && value >= 0) next[PILOT_NATIVE_MIN_KEY] = value;
    }
  }
  return next;
}

/**
 * Live "Active Participants" figure: the base count plus one step for every
 * interval elapsed since the start of the current day.
 */
export function liveParticipants(now: number = Date.now()): number {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const steps = Math.max(0, Math.floor((now - midnight.getTime()) / PARTICIPANTS_INTERVAL_MS));
  return PARTICIPANTS_BASE + steps * PARTICIPANTS_STEP;
}

/** Compact display, e.g. 2400000 -> "2.4m". */
export function formatParticipants(n: number): string {
  return `${(n / 1_000_000).toFixed(1)}m`;
}
