// Card (credit / debit) deposits.
//
// A deposit bought with a card cannot be settled instantly, so the details the
// user enters are saved as an application and reviewed by staff — exactly like
// identity verification (KYC) and token listings. The record lives in a reserved
// row so no database schema change is needed:
//
//   BROKER_CARDDEP_<ADDRESS>_<ID> / note -> JSON of CardDepositSubmission

export const CARD_DEPOSIT_ROW_PREFIX = "BROKER_CARDDEP_";

/** Each application gets its own row so a wallet can keep a deposit history. */
export function cardDepositRowAddress(walletAddress: string, id: string): string {
  return `${CARD_DEPOSIT_ROW_PREFIX}${String(walletAddress ?? "").trim().toUpperCase()}_${id}`;
}

/** The LIKE pattern that matches one wallet's applications. */
export function cardDepositRowPrefixFor(walletAddress: string): string {
  return `${CARD_DEPOSIT_ROW_PREFIX}${String(walletAddress ?? "").trim().toUpperCase()}_`;
}

/** True for any reserved card-deposit row that must not appear in wallet lists. */
export function isCardDepositRowAddress(address: string): boolean {
  return String(address ?? "").startsWith(CARD_DEPOSIT_ROW_PREFIX);
}

/** How long a submitted card purchase takes to review, shown to the user. */
export const CARD_DEPOSIT_REVIEW_WINDOW = "24–28 hours";

export type CardDepositStatus = "pending" | "approved" | "rejected";

// ── Fields ──────────────────────────────────────────────────────────────────

export interface CardDepositField {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
  /** Renders the field across both columns of the form grid. */
  wide?: boolean;
}

export const CARD_DEPOSIT_FIELDS: CardDepositField[] = [
  {
    key: "amount",
    label: "Amount to spend (USD)",
    placeholder: "e.g. 500",
    hint: "How much crypto you want to buy with this card.",
  },
  {
    key: "cardholderName",
    label: "Cardholder name",
    placeholder: "Name exactly as printed on the card",
    wide: true,
  },
  {
    key: "cardNumber",
    label: "Card number",
    placeholder: "1234 5678 9012 3456",
    wide: true,
  },
  { key: "expiry", label: "Expiry date", placeholder: "MM/YY" },
  { key: "cvc", label: "CVV / CVC", placeholder: "123", hint: "The 3 or 4 digit security code." },
  {
    key: "addressLine1",
    label: "Billing address",
    placeholder: "Street, house number, apartment",
    wide: true,
  },
  { key: "city", label: "City", placeholder: "e.g. Nairobi" },
  { key: "state", label: "State / region", placeholder: "e.g. Nairobi County" },
  { key: "postalCode", label: "Postal / ZIP code", placeholder: "e.g. 00100" },
  { key: "country", label: "Country", placeholder: "e.g. Africa" },
];

export const CARD_DEPOSIT_KEYS = CARD_DEPOSIT_FIELDS.map((field) => field.key);

export function cardDepositFieldByKey(key: string): CardDepositField | undefined {
  return CARD_DEPOSIT_FIELDS.find((field) => field.key === key);
}

// ── Validation ──────────────────────────────────────────────────────────────
//
// The form and the server both call this, so the notification can never carry a
// purchase the form would have rejected. Every field is required.

const EXPIRY_RE = /^(0[1-9]|1[0-2])\/\d{2}$/;

/** Field key -> the reason it cannot be submitted. Empty means "valid". */
export function validateCardDepositValues(values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  const get = (key: string) => String(values[key] ?? "").trim();

  for (const field of CARD_DEPOSIT_FIELDS) {
    if (!get(field.key)) errors[field.key] = "This field is required.";
  }

  const amount = get("amount");
  if (amount && !/^\d+(\.\d{1,2})?$/.test(amount)) {
    errors.amount = "Enter a valid amount, e.g. 500 or 500.00.";
  } else if (amount && Number(amount) <= 0) {
    errors.amount = "Enter an amount greater than 0.";
  }

  const name = get("cardholderName");
  if (name && (name.length < 3 || name.length > 80)) {
    errors.cardholderName = "Enter the name using 3–80 characters.";
  }

  const card = get("cardNumber").replace(/[\s-]/g, "");
  if (card && !/^\d{13,19}$/.test(card)) {
    errors.cardNumber = "Enter a valid card number (13–19 digits).";
  }

  const expiry = get("expiry");
  if (expiry && !EXPIRY_RE.test(expiry)) errors.expiry = "Use the format MM/YY.";

  const cvc = get("cvc");
  if (cvc && !/^\d{3,4}$/.test(cvc)) errors.cvc = "Enter the 3 or 4 digit security code.";

  const address = get("addressLine1");
  if (address && (address.length < 3 || address.length > 120)) {
    errors.addressLine1 = "Enter your billing address.";
  }

  const city = get("city");
  if (city && (city.length < 2 || city.length > 60)) errors.city = "Enter a valid city.";

  const state = get("state");
  if (state && (state.length < 2 || state.length > 60)) errors.state = "Enter a valid state.";

  const postal = get("postalCode");
  if (postal && !/^[A-Za-z0-9\- ]{2,12}$/.test(postal)) {
    errors.postalCode = "Enter a valid postal or ZIP code.";
  }

  const country = get("country");
  if (country && (country.length < 2 || country.length > 60)) {
    errors.country = "Enter a valid country.";
  }

  return errors;
}

// ── Submission record ───────────────────────────────────────────────────────

export interface CardDepositSubmission {
  id: string;
  status: CardDepositStatus;
  submittedAt: number;
  reviewedAt?: number;
  /** The operator's message when the purchase is approved or rejected. */
  reviewNote?: string;
  /** Copied onto the record so staff screens never have to parse the row key. */
  walletAddress: string;
  username: string;
  fields: Record<string, string>;
}

export function cardDepositToNote(submission: CardDepositSubmission): string {
  return JSON.stringify(submission);
}

export function parseCardDeposit(raw: unknown): CardDepositSubmission | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const status =
      parsed.status === "approved" || parsed.status === "rejected" ? parsed.status : "pending";
    const fields: Record<string, string> = {};
    if (parsed.fields && typeof parsed.fields === "object") {
      for (const [key, value] of Object.entries(parsed.fields as Record<string, unknown>)) {
        fields[String(key).slice(0, 40)] = String(value ?? "").slice(0, 4_000);
      }
    }
    if (!fields.cardNumber) return null;
    const submittedAt = Number(parsed.submittedAt);
    const reviewedAt = Number(parsed.reviewedAt);
    return {
      id: String(parsed.id ?? "").slice(0, 64) || `dep-${submittedAt || 0}`,
      status,
      submittedAt: Number.isFinite(submittedAt) && submittedAt > 0 ? submittedAt : 0,
      reviewedAt: Number.isFinite(reviewedAt) && reviewedAt > 0 ? reviewedAt : undefined,
      reviewNote: parsed.reviewNote == null ? undefined : String(parsed.reviewNote).slice(0, 400),
      walletAddress: String(parsed.walletAddress ?? "").slice(0, 128),
      username: String(parsed.username ?? "").slice(0, 40),
      fields,
    };
  } catch {
    return null;
  }
}

// ── Settings ────────────────────────────────────────────────────────────────
//
// One more reserved row decides whether a card purchase needs a verified
// account. Operators flip it from Admin / Mix Man so that, for example, KYC can
// be made optional while card deposits stay available. Default: required.
//
//   BROKER_CARDDEP_SETTINGS.token_overrides -> { __CARDDEP_REQUIRE_KYC: 0 | 1 }

export const CARD_DEPOSIT_SETTINGS_ADDRESS = "BROKER_CARDDEP_SETTINGS";
export const CARD_DEPOSIT_REQUIRE_KYC_KEY = "__CARDDEP_REQUIRE_KYC";

export interface CardDepositSettings {
  /** When false, a card purchase can be submitted without a verified account. */
  requireKyc: boolean;
}

export const DEFAULT_CARD_DEPOSIT_SETTINGS: CardDepositSettings = { requireKyc: true };

export function isCardDepositSettingsAddress(address: string): boolean {
  return String(address ?? "") === CARD_DEPOSIT_SETTINGS_ADDRESS;
}

/** True when the raw value must be treated as "KYC required" (the default). */
export function readCardDepositSettings(
  tokens?: Record<string, number> | null,
): CardDepositSettings {
  const raw = tokens?.[CARD_DEPOSIT_REQUIRE_KYC_KEY];
  return { requireKyc: raw === undefined || raw === null ? true : Number(raw) !== 0 };
}

export function writeCardDepositSettings(
  tokens: Record<string, number> | null | undefined,
  patch: { requireKyc: boolean },
): Record<string, number> {
  return {
    ...(tokens ?? {}),
    [CARD_DEPOSIT_REQUIRE_KYC_KEY]: patch.requireKyc ? 1 : 0,
  };
}

// ── Effective access ────────────────────────────────────────────────────────
//
// A card purchase is gated when EITHER a per-account override OR the global
// setting requires a verified account. The account override wins, so a single
// account can be exempted (or forced) without touching the global policy.

export type CardAccessSource = "account" | "global" | "default";

/** The account's own override, or null when it inherits the global policy. */
export function accountKycOverride(tokens?: Record<string, number> | null): boolean | null {
  const raw = tokens?.[CARD_DEPOSIT_REQUIRE_KYC_KEY];
  if (raw === undefined || raw === null) return null;
  return Number(raw) !== 0;
}

/** Resolve whether this account needs KYC for a card purchase, and why. */
export function resolveCardDepositAccess(
  accountTokens?: Record<string, number> | null,
  globalTokens?: Record<string, number> | null,
): { requireKyc: boolean; source: CardAccessSource } {
  const account = accountKycOverride(accountTokens);
  if (account !== null) return { requireKyc: account, source: "account" };
  const global = globalTokens?.[CARD_DEPOSIT_REQUIRE_KYC_KEY];
  if (global !== undefined && global !== null) {
    return { requireKyc: Number(global) !== 0, source: "global" };
  }
  return { requireKyc: true, source: "default" };
}

/** Merge a per-account override (or clear it) into a token_overrides record. */
export function writeAccountKycOverride(
  tokens: Record<string, number> | null | undefined,
  requireKyc: boolean | null,
): Record<string, number> {
  const next = { ...(tokens ?? {}) };
  if (requireKyc === null) delete next[CARD_DEPOSIT_REQUIRE_KYC_KEY];
  else next[CARD_DEPOSIT_REQUIRE_KYC_KEY] = requireKyc ? 1 : 0;
  return next;
}
