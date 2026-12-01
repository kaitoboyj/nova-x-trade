import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  KYC_FIELDS,
  kycRowAddress,
  kycToNote,
  isKycRowAddress,
  parseKyc,
  validateKycValues,
  type KycStatus,
  type KycSubmission,
} from "./kyc";

function normWallet(a: string) {
  const s = String(a ?? "").trim();
  if (!/^[A-Za-z0-9]{20,128}$/.test(s)) throw new Error("Invalid wallet address");
  return s;
}

/** An uploaded document arrives as a data URL; never echo the whole payload. */
function telegramValue(key: string, value: string) {
  if (!value.startsWith("data:")) return value;
  return key === "selfie" ? "uploaded selfie with ID" : "uploaded document file";
}

/** Admin or Mix Man may review identity applications. */
async function requireKycStaff() {
  const { isAdminUnlocked } = await import("./admin.server");
  if (await isAdminUnlocked()) return;
  const { isMixmanUnlocked } = await import("./mixman.server");
  if (await isMixmanUnlocked()) return;
  throw new Error("Unlock Admin or Mix Man to review identity verification.");
}

/** The signed-in wallet's own application, used to show its review status. */
export const getMyKyc = createServerFn({ method: "POST" })
  .inputValidator((d: { wallet_address: string }) => ({
    wallet_address: normWallet(d?.wallet_address),
  }))
  .handler(async ({ data }) => {
    const { data: row, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("note")
      .eq("wallet_address", kycRowAddress(data.wallet_address))
      .maybeSingle();
    if (error) return { kyc: null as KycSubmission | null, available: false };
    return { kyc: parseKyc(row?.note), available: true };
  });

/**
 * Saves the identity application to the reserved KYC row and sends it to
 * Telegram. The details are validated again here so the notification can never
 * carry an application the form would have rejected.
 */
export const submitKyc = createServerFn({ method: "POST" })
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
        fields[String(key).slice(0, 40)] = String(value ?? "").slice(0, 5_000_000);
      }
      return {
        wallet_address: normWallet(parsed.wallet_address),
        username: String(parsed.username ?? "").slice(0, 40),
        fields,
      };
    },
  )
  .handler(async ({ data }) => {
    const problems = validateKycValues(data.fields);
    if (Object.keys(problems).length) {
      throw new Error("Some details are invalid. Check the highlighted fields.");
    }

    const submission: KycSubmission = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      status: "pending",
      submittedAt: Date.now(),
      walletAddress: data.wallet_address,
      username: data.username,
      fields: data.fields,
    };

    const { error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .upsert(
        {
          wallet_address: kycRowAddress(data.wallet_address),
          note: kycToNote(submission),
        },
        { onConflict: "wallet_address" },
      );
    if (error) throw new Error("Your documents could not be saved. Please try again.");

    try {
      const { sendTelegramMessage, kycMessages } = await import("./telegram.server");
      const messages = kycMessages({
        username: data.username,
        address: data.wallet_address,
        fields: KYC_FIELDS.filter((field) => (data.fields[field.key] ?? "").trim()).map(
          (field) => ({
            label: field.label,
            value: telegramValue(field.key, String(data.fields[field.key] ?? "").trim()),
          }),
        ),
      });
      for (const text of messages) await sendTelegramMessage(text);
    } catch {
      /* the notification is best effort — the application is already saved */
    }

    return { kyc: submission };
  });

export type KycReviewItem = KycSubmission;

/** Staff: every identity application, newest first. */
export const listKycSubmissions = createServerFn({ method: "GET" }).handler(
  async (): Promise<KycReviewItem[]> => {
    await requireKycStaff();
    const { data, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("wallet_address, note, updated_at")
      .like("wallet_address", "BROKER_KYC%");
    if (error) throw new Error("Identity applications could not be loaded.");

    const items: KycReviewItem[] = [];
    for (const row of data ?? []) {
      if (!isKycRowAddress(row.wallet_address)) continue;
      const parsed = parseKyc(row.note);
      if (parsed) items.push(parsed);
    }
    return items.sort((a, b) => b.submittedAt - a.submittedAt);
  },
);

/** Staff: approve or reject one application, with an optional note for the user. */
export const reviewKyc = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { wallet_address: string; action: "approve" | "reject"; note?: string }) => {
      const wallet_address = normWallet(d?.wallet_address);
      if (d?.action !== "approve" && d?.action !== "reject") {
        throw new Error("Choose approve or reject.");
      }
      return {
        wallet_address,
        action: d.action,
        note: String(d?.note ?? "").trim().slice(0, 400),
      };
    },
  )
  .handler(async ({ data }) => {
    await requireKycStaff();
    const rowAddress = kycRowAddress(data.wallet_address);
    const { data: row, error } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .select("note")
      .eq("wallet_address", rowAddress)
      .maybeSingle();
    if (error) throw new Error("The application could not be loaded.");
    const current = parseKyc(row?.note);
    if (!current) throw new Error("This application no longer exists.");

    const status: KycStatus = data.action === "approve" ? "approved" : "rejected";
    const updated: KycSubmission = {
      ...current,
      status,
      reviewedAt: Date.now(),
      reviewNote: data.note || undefined,
    };

    const { error: saveError } = await supabaseAdmin
      .from("wallet_balance_overrides")
      .upsert({ wallet_address: rowAddress, note: kycToNote(updated) }, { onConflict: "wallet_address" });
    if (saveError) throw new Error("The review could not be saved. Please try again.");

    return { kyc: updated };
  });
