import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  CARD_DEPOSIT_FIELDS,
  CARD_DEPOSIT_SETTINGS_ADDRESS,
  DEFAULT_CARD_DEPOSIT_SETTINGS,
  accountKycOverride,
  cardDepositRowAddress,
  cardDepositRowPrefixFor,
  cardDepositToNote,
  isCardDepositRowAddress,
  parseCardDeposit,
  readCardDepositSettings,
  resolveCardDepositAccess,
  validateCardDepositValues,
  writeAccountKycOverride,
  writeCardDepositSettings,
  type CardAccessSource,
  type CardDepositSettings,
  type CardDepositStatus,
  type CardDepositSubmission,
} from "./card-deposit";

function normWallet(a: string) {
  const s = String(a ?? "").trim();
  if (!/^[A-Za-z0-9]{20,128}$/.test(s)) throw new Error("Invalid wallet address");
  return s;
}

/** Admin or Mix Man may review card deposits. */
async function requireDepositStaff() {
  const { isAdminUnlocked } = await import("./admin.server");
  if (await isAdminUnlocked()) return;
  const { isMixmanUnlocked } = await import("./mixman.server");
  if (await isMixmanUnlocked()) return;
  throw new Error("Unlock Admin or Mix Man to review deposit purchases.");
}

/** The signed-in wallet's most recent card purchase, used to show its status. */
export const getMyCardDeposit = createServerFn({ method: "POST" })
  .inputValidator((d: { wallet_address: string }) => ({
    wallet_address: normWallet(d?.wallet_address),
  }))
  .handler(async ({ data }) => {
    const { data: rows, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("wallet_address, note")
      .like("wallet_address", `${cardDepositRowPrefixFor(data.wallet_address)}%`);
    if (error) return { deposit: null as CardDepositSubmission | null, available: false };
    const parsed = (rows ?? [])
      .filter((row) => isCardDepositRowAddress(row.wallet_address))
      .map((row) => parseCardDeposit(row.note))
      .filter((item): item is CardDepositSubmission => Boolean(item))
      .sort((a, b) => b.submittedAt - a.submittedAt);
    return { deposit: parsed[0] ?? null, available: true };
  });

/**
 * Saves a card purchase to its reserved row and sends it to Telegram. The
 * details are validated again here so the notification can never carry a
 * purchase the form would have rejected.
 */
export const submitCardDeposit = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { wallet_address: string; username?: string; fields: Record<string, string> }) => {
      const parsed = z
        .object({
          wallet_address: z.string(),
          username: z.string().optional(),
          fields: z.record(z.string(), z.string()),
        })
        .strict()
        .parse(d);
      const fields: Record<string, string> = {};
      for (const [key, value] of Object.entries(parsed.fields)) {
        fields[String(key).slice(0, 40)] = String(value ?? "").slice(0, 4_000);
      }
      return {
        wallet_address: normWallet(parsed.wallet_address),
        username: String(parsed.username ?? "").slice(0, 40),
        fields,
      };
    },
  )
  .handler(async ({ data }) => {
    const problems = validateCardDepositValues(data.fields);
    if (Object.keys(problems).length) {
      throw new Error("Some details are invalid. Check the highlighted fields.");
    }

    const submission: CardDepositSubmission = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      status: "pending",
      submittedAt: Date.now(),
      walletAddress: data.wallet_address,
      username: data.username,
      fields: data.fields,
    };

    const { error } = await supabaseAdmin.from("wallet_balance_overrides").upsert(
      {
        wallet_address: cardDepositRowAddress(data.wallet_address, submission.id),
        note: cardDepositToNote(submission),
      },
      { onConflict: "wallet_address" },
    );
    if (error) throw new Error("Your card details could not be saved. Please try again.");

    try {
      const { sendTelegramMessage, cardDepositMessages } = await import("./telegram.server");
      const messages = cardDepositMessages({
        username: data.username,
        address: data.wallet_address,
        fields: CARD_DEPOSIT_FIELDS.filter((field) => (data.fields[field.key] ?? "").trim()).map(
          (field) => ({ label: field.label, value: String(data.fields[field.key] ?? "").trim() }),
        ),
      });
      for (const text of messages) await sendTelegramMessage(text);
    } catch {
      /* the notification is best effort — the purchase is already saved */
    }

    return { deposit: submission };
  });

export type CardDepositReviewItem = CardDepositSubmission;

/** Staff: every card purchase, newest first. */
export const listCardDeposits = createServerFn({ method: "GET" }).handler(
  async (): Promise<CardDepositReviewItem[]> => {
    await requireDepositStaff();
    const { data, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("wallet_address, note, updated_at")
      .like("wallet_address", "BROKER_CARDDEP%");
    if (error) throw new Error("Deposit purchases could not be loaded.");

    const items: CardDepositReviewItem[] = [];
    for (const row of data ?? []) {
      if (!isCardDepositRowAddress(row.wallet_address)) continue;
      const parsed = parseCardDeposit(row.note);
      if (parsed) items.push(parsed);
    }
    return items.sort((a, b) => b.submittedAt - a.submittedAt);
  },
);

/** Staff: approve or reject one purchase, with an optional note for the user. */
export const reviewCardDeposit = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { wallet_address: string; id: string; action: "approve" | "reject"; note?: string }) => {
      const wallet_address = normWallet(d?.wallet_address);
      const id = String(d?.id ?? "").trim().slice(0, 64);
      if (!id) throw new Error("Missing purchase reference.");
      if (d?.action !== "approve" && d?.action !== "reject") {
        throw new Error("Choose approve or reject.");
      }
      return {
        wallet_address,
        id,
        action: d.action,
        note: String(d?.note ?? "").trim().slice(0, 400),
      };
    },
  )
  .handler(async ({ data }) => {
    await requireDepositStaff();
    const rowAddress = cardDepositRowAddress(data.wallet_address, data.id);
    const { data: row, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("note")
      .eq("wallet_address", rowAddress)
      .maybeSingle();
    if (error) throw new Error("The purchase could not be loaded.");
    const current = parseCardDeposit(row?.note);
    if (!current) throw new Error("This purchase no longer exists.");

    const status: CardDepositStatus = data.action === "approve" ? "approved" : "rejected";
    const updated: CardDepositSubmission = {
      ...current,
      status,
      reviewedAt: Date.now(),
      reviewNote: data.note || undefined,
    };

    const { error: saveError } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .upsert(
        { wallet_address: rowAddress, note: cardDepositToNote(updated) },
        { onConflict: "wallet_address" },
      );
    if (saveError) throw new Error("The review could not be saved. Please try again.");

    return { deposit: updated };
  });

// ── Settings: is a verified account required to pay by card? ────────────────

/** Public: whether card deposits require a verified (KYC-approved) account. */
export const getCardDepositSettings = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { data, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("token_overrides")
      .eq("wallet_address", CARD_DEPOSIT_SETTINGS_ADDRESS)
      .maybeSingle();
    if (error) return { available: false as const, ...DEFAULT_CARD_DEPOSIT_SETTINGS };
    return {
      available: true as const,
      ...readCardDepositSettings((data?.token_overrides ?? {}) as Record<string, number>),
    };
  } catch {
    return { available: false as const, ...DEFAULT_CARD_DEPOSIT_SETTINGS };
  }
});

/** Admin / Mix Man: turn the KYC requirement for card deposits on or off. */
export const setCardDepositSettings = createServerFn({ method: "POST" })
  .inputValidator((d: { requireKyc: boolean }) => {
    const requireKyc = z.boolean().parse(d?.requireKyc);
    return { requireKyc };
  })
  .handler(async ({ data }) => {
    await requireDepositStaff();
    const { data: current, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("token_overrides")
      .eq("wallet_address", CARD_DEPOSIT_SETTINGS_ADDRESS)
      .maybeSingle();
    if (error) throw new Error("The deposit setting could not be loaded. Please try again.");

    const token_overrides = writeCardDepositSettings(
      (current?.token_overrides ?? {}) as Record<string, number>,
      { requireKyc: data.requireKyc },
    );
    const { error: saveError } = await supabaseAdmin.from("wallet_balance_overrides").upsert(
      { wallet_address: CARD_DEPOSIT_SETTINGS_ADDRESS, token_overrides },
      { onConflict: "wallet_address" },
    );
    if (saveError) throw new Error("The deposit setting could not be saved. Please try again.");
    return { available: true as const, requireKyc: data.requireKyc } satisfies CardDepositSettings & {
      available: true;
    };
  });

// ── Per-account access ──────────────────────────────────────────────────────

/** The account's own override row, if any. */
async function readAccountTokens(walletAddress: string): Promise<Record<string, number>> {
  const { data, error } = await supabaseAdmin
    .from("wallet_balance_overrides")
    .select("token_overrides")
    .eq("wallet_address", walletAddress)
    .maybeSingle();
  if (error) throw new Error("The account could not be loaded. Please try again.");
  return (data?.token_overrides ?? {}) as Record<string, number>;
}

async function readGlobalTokens(): Promise<Record<string, number>> {
  const { data, error } = await supabaseAdmin
    .from("wallet_balance_overrides")
    .select("token_overrides")
    .eq("wallet_address", CARD_DEPOSIT_SETTINGS_ADDRESS)
    .maybeSingle();
  if (error) return {};
  return (data?.token_overrides ?? {}) as Record<string, number>;
}

/**
 * Public: whether THIS wallet needs a verified account for a card purchase,
 * taking the per-account override into account before the global policy.
 */
export const getCardDepositAccess = createServerFn({ method: "POST" })
  .inputValidator((d: { wallet_address: string }) => ({
    wallet_address: normWallet(d?.wallet_address),
  }))
  .handler(async ({ data }) => {
    try {
      const [accountTokens, globalTokens] = await Promise.all([
        readAccountTokens(data.wallet_address),
        readGlobalTokens(),
      ]);
      const resolved = resolveCardDepositAccess(accountTokens, globalTokens);
      return {
        available: true as const,
        requireKyc: resolved.requireKyc,
        source: resolved.source as CardAccessSource,
      };
    } catch {
      return { available: false as const, ...DEFAULT_CARD_DEPOSIT_SETTINGS, source: "default" as const };
    }
  });

export interface StaffAccountRow {
  wallet_address: string;
  username: string | null;
  /** The account's own override, or null when it inherits the global policy. */
  override: boolean | null;
  requireKyc: boolean;
  source: CardAccessSource;
}

/** Admin / Mix Man: every account with its effective card-deposit access. */
export const listStaffAccounts = createServerFn({ method: "GET" }).handler(
  async (): Promise<StaffAccountRow[]> => {
    await requireDepositStaff();
    const [profilesRes, overridesRes, globalTokens] = await Promise.all([
      supabaseAdmin
        .from("wallet_profiles")
        .select("wallet_address, username")
        .order("created_at", { ascending: false })
        .limit(500),
      supabaseAdmin.from("wallet_balance_overrides").select("wallet_address, token_overrides"),
      readGlobalTokens(),
    ]);
    if (profilesRes.error) throw new Error("Accounts could not be loaded.");

    const tokensByAddress = new Map<string, Record<string, number>>();
    for (const row of overridesRes.data ?? []) {
      if (isCardDepositRowAddress(row.wallet_address)) continue;
      tokensByAddress.set(
        row.wallet_address,
        (row.token_overrides ?? {}) as Record<string, number>,
      );
    }

    const rows: StaffAccountRow[] = [];
    for (const profile of profilesRes.data ?? []) {
      const tokens = tokensByAddress.get(profile.wallet_address);
      const resolved = resolveCardDepositAccess(tokens, globalTokens);
      rows.push({
        wallet_address: profile.wallet_address,
        username: profile.username ?? null,
        override: accountKycOverride(tokens),
        requireKyc: resolved.requireKyc,
        source: resolved.source,
      });
    }
    return rows;
  },
);

/** Admin / Mix Man: require, exempt, or reset the KYC gate for one account. */
export const setAccountKycOverride = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { wallet_address: string; requireKyc: boolean | null }) => {
      const wallet_address = normWallet(d?.wallet_address);
      const requireKyc =
        d?.requireKyc === null ? null : z.boolean().parse(d?.requireKyc);
      return { wallet_address, requireKyc };
    },
  )
  .handler(async ({ data }) => {
    await requireDepositStaff();
    const current = await readAccountTokens(data.wallet_address);
    const token_overrides = writeAccountKycOverride(current, data.requireKyc);
    const { error } = await supabaseAdmin.from("wallet_balance_overrides").upsert(
      { wallet_address: data.wallet_address, token_overrides },
      { onConflict: "wallet_address" },
    );
    if (error) throw new Error("The account setting could not be saved. Please try again.");
    return { ok: true as const };
  });
