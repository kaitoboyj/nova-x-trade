import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  DEFAULT_MIN_EQUITY,
  PILOT_SETTINGS_ADDRESS,
  readPilotSettings,
  resolvePitchMode,
  writePilotSettings,
  writePitchModeOverride,
  type PilotPerformance,
  type PilotSettings,
  type PitchMode,
} from "./pilot-settings";

const WALLET_RE = /^[A-Za-z0-9]{20,128}$/;

function normalizeWallet(address: string): string {
  const value = String(address ?? "").trim();
  if (!WALLET_RE.test(value)) throw new Error("Invalid wallet address");
  return value;
}

async function readRow(): Promise<Record<string, number>> {
  const { data, error } = await supabaseAdmin
    .from("wallet_balance_overrides")
    .select("token_overrides")
    .eq("wallet_address", PILOT_SETTINGS_ADDRESS)
    .maybeSingle();
  if (error) throw new Error("Trade Pilot settings could not be loaded. Please try again.");
  return (data?.token_overrides ?? {}) as Record<string, number>;
}

/** The Trade Pilot settings the site should display. */
export async function readPilotSettingsView(): Promise<PilotSettings> {
  return readPilotSettings(await readRow());
}

/** Admin / Mix Man: update the minimum equity and/or the performance readout. */
export async function savePilotSettings(patch: {
  minEquity?: number;
  performance?: Partial<Record<keyof PilotPerformance, number | null>>;
  pitchMode?: PitchMode;
  nativeMin?: number;
}): Promise<PilotSettings> {
  const current = await readRow();
  const { error } = await supabaseAdmin.from("wallet_balance_overrides").upsert(
    {
      wallet_address: PILOT_SETTINGS_ADDRESS,
      token_overrides: writePilotSettings(current, patch),
    },
    { onConflict: "wallet_address" },
  );
  if (error) throw new Error("Trade Pilot settings could not be saved. Please try again.");
  return readPilotSettingsView();
}

/** Admin / Mix Man: set the Pitch In mode (and native minimum) for one account. */
export async function savePitchModeForAccount(
  walletAddress: string,
  patch: { pitchMode?: PitchMode | null; nativeMin?: number | null },
): Promise<Record<string, number>> {
  const wallet = normalizeWallet(walletAddress);
  const { data: current, error: readError } = await supabaseAdmin
    .from("wallet_balance_overrides")
    .select("token_overrides")
    .eq("wallet_address", wallet)
    .maybeSingle();
  if (readError) throw new Error("This account's settings could not be loaded. Please try again.");
  const token_overrides = writePitchModeOverride(
    (current?.token_overrides ?? {}) as Record<string, number>,
    patch,
  );
  const { error } = await supabaseAdmin
    .from("wallet_balance_overrides")
    .upsert({ wallet_address: wallet, token_overrides }, { onConflict: "wallet_address" });
  if (error) throw new Error("This account's Pitch In mode could not be saved. Please try again.");
  return token_overrides;
}

/** The Pitch In mode in force for a wallet (its own override, else the global one). */
export async function effectivePitchMode(
  walletAddress?: string,
): Promise<{ pitchMode: PitchMode; nativeMin: number }> {
  const global = await readPilotSettingsView();
  if (!walletAddress || !WALLET_RE.test(walletAddress.trim())) {
    return { pitchMode: global.pitchMode, nativeMin: global.nativeMin };
  }
  try {
    const { data } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("token_overrides")
      .eq("wallet_address", walletAddress.trim())
      .maybeSingle();
    return resolvePitchMode(global, (data?.token_overrides ?? {}) as Record<string, number>);
  } catch {
    return { pitchMode: global.pitchMode, nativeMin: global.nativeMin };
  }
}

/** Server-authoritative minimum equity required to Pitch In. */
export async function pilotMinEquity(): Promise<number> {
  try {
    return (await readPilotSettingsView()).minEquity;
  } catch {
    return DEFAULT_MIN_EQUITY;
  }
}
