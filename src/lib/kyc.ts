// Identity verification (KYC).
//
// Everything a regulated exchange must collect from an account before it can be
// trusted with money: who the person is, the government document they hold and
// its number, their tax identifier (SSN / TIN), where they live, the source of
// their funds, and images of the documents themselves.
//
// A submission is kept in a reserved row the same way token listings, notices,
// PINs and alerts are, so no database schema change is needed:
//
//   BROKER_KYC_<ADDRESS> / note -> JSON of KycSubmission

export const KYC_ROW_PREFIX = "BROKER_KYC_";

export function kycRowAddress(walletAddress: string): string {
  return `${KYC_ROW_PREFIX}${String(walletAddress ?? "").trim().toUpperCase()}`;
}

/** True for any reserved KYC row that must not appear in wallet lists. */
export function isKycRowAddress(address: string): boolean {
  return String(address ?? "").startsWith(KYC_ROW_PREFIX);
}

/** How long a submitted application takes to review, shown to the user. */
export const KYC_REVIEW_WINDOW = "24–28 hours";

export type KycStatus = "pending" | "approved" | "rejected";

// ── Fields ──────────────────────────────────────────────────────────────────
//
// Grouped the way the form renders them. `type` drives the control: text input,
// select, textarea or a file upload stored as a data URL.

export type KycFieldType = "text" | "select" | "textarea" | "upload";

export interface KycField {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
  required?: boolean;
  type?: KycFieldType;
  /** Renders the field across both columns of the form grid. */
  wide?: boolean;
  /** Choices for a `select` field. */
  options?: string[];
  /** Accepted file types for an `upload` field. */
  accept?: string;
}

export interface KycFieldGroup {
  id: "identity" | "tax" | "documents";
  title: string;
  hint: string;
  fields: KycField[];
}

export const KYC_ID_TYPES = ["Passport", "National ID card", "Driver's licence"] as const;
export const KYC_FUND_SOURCES = [
  "Salary / employment",
  "Business income",
  "Investments",
  "Savings",
  "Other",
] as const;

export const KYC_FIELD_GROUPS: KycFieldGroup[] = [
  {
    id: "identity",
    title: "Personal details",
    hint: "Your details exactly as they appear on your government-issued document.",
    fields: [
      {
        key: "fullName",
        label: "Full legal name",
        placeholder: "e.g. Ada Nneka Okonkwo",
        required: true,
      },
      {
        key: "dateOfBirth",
        label: "Date of birth",
        placeholder: "YYYY-MM-DD",
        hint: "You must be at least 18 years old to verify an account.",
        required: true,
      },
      {
        key: "nationality",
        label: "Nationality",
        placeholder: "e.g. Nigerian",
        required: true,
      },
      {
        key: "idType",
        label: "Document type",
        placeholder: "Select your document",
        required: true,
        type: "select",
        options: [...KYC_ID_TYPES],
      },
      {
        key: "idNumber",
        label: "Document number",
        placeholder: "e.g. A01234567",
        hint: "The number printed on the ID you upload below.",
        required: true,
      },
      {
        key: "idExpiry",
        label: "Document expiry date",
        placeholder: "YYYY-MM-DD",
        hint: "Leave blank for documents that do not expire.",
      },
    ],
  },
  {
    id: "tax",
    title: "Tax & residential address",
    hint: "Required by financial regulations to confirm who we are dealing with.",
    fields: [
      {
        key: "ssn",
        label: "SSN / Tax identification number",
        placeholder: "e.g. 123-45-6789",
        hint: "Your Social Security Number or national tax ID.",
        required: true,
      },
      {
        key: "addressLine1",
        label: "Residential address",
        placeholder: "Street, house number, apartment",
        required: true,
        wide: true,
      },
      { key: "city", label: "City", placeholder: "e.g. Lagos", required: true },
      { key: "state", label: "State / region", placeholder: "e.g. Lagos State", required: true },
      { key: "postalCode", label: "Postal / ZIP code", placeholder: "e.g. 101241", required: true },
      { key: "country", label: "Country of residence", placeholder: "e.g. Nigeria", required: true },
      {
        key: "sourceOfFunds",
        label: "Source of funds",
        placeholder: "Select the main source",
        hint: "Where the money you trade with comes from.",
        required: true,
        type: "select",
        options: [...KYC_FUND_SOURCES],
      },
    ],
  },
  {
    id: "documents",
    title: "Document uploads",
    hint: "Clear, well-lit photos or scans. Every edge of the document must be visible.",
    fields: [
      {
        key: "idFront",
        label: "Government ID — front",
        placeholder: "Upload the front of your ID",
        hint: "JPG, PNG or PDF up to 4 MB.",
        required: true,
        type: "upload",
        wide: true,
        accept: "image/*,application/pdf",
      },
      {
        key: "idBack",
        label: "Government ID — back",
        placeholder: "Upload the back of your ID",
        hint: "Required for ID cards and driver's licences. Skip for passports.",
        type: "upload",
        wide: true,
        accept: "image/*,application/pdf",
      },
      {
        key: "selfie",
        label: "Photo of you holding your ID",
        placeholder: "Upload a selfie with your ID",
        hint: "Your face and the document must both be clearly visible.",
        required: true,
        type: "upload",
        wide: true,
        accept: "image/*",
      },
      {
        key: "proofOfAddress",
        label: "Proof of address",
        placeholder: "Upload a utility bill or bank statement",
        hint: "Optional. A bill or statement from the last 3 months that shows your name and address.",
        type: "upload",
        wide: true,
        accept: "image/*,application/pdf",
      },
    ],
  },
];

export const KYC_FIELDS: KycField[] = KYC_FIELD_GROUPS.flatMap((group) => group.fields);
export const KYC_REQUIRED_KEYS = KYC_FIELDS.filter((field) => field.required).map(
  (field) => field.key,
);

/** Fields whose value is an uploaded file (stored as a data URL). */
export const KYC_UPLOAD_KEYS = KYC_FIELDS.filter((field) => field.type === "upload").map(
  (field) => field.key,
);

export function kycFieldByKey(key: string): KycField | undefined {
  return KYC_FIELDS.find((field) => field.key === key);
}

// ── Validation ──────────────────────────────────────────────────────────────
//
// The form and the server both call this, so they agree on what "invalid"
// means and Telegram can never carry an application the form would reject.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time);
}

/** Field key -> the reason it cannot be submitted. Empty means "valid". */
export function validateKycValues(values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  const get = (key: string) => String(values[key] ?? "").trim();

  for (const field of KYC_FIELDS) {
    if (field.required && !get(field.key)) errors[field.key] = "This field is required.";
  }

  const fullName = get("fullName");
  if (fullName && (fullName.length < 3 || fullName.length > 80)) {
    errors.fullName = "Enter your name using 3–80 characters.";
  }

  const dob = get("dateOfBirth");
  if (dob && !isRealDate(dob)) errors.dateOfBirth = "Use the format YYYY-MM-DD.";

  const idType = get("idType");
  if (idType && !(KYC_ID_TYPES as readonly string[]).includes(idType)) {
    errors.idType = "Choose a supported document.";
  }

  const idNumber = get("idNumber");
  if (idNumber && !/^[A-Za-z0-9\-/ ]{3,40}$/.test(idNumber)) {
    errors.idNumber = "Use 3–40 letters, numbers, spaces, / or -.";
  }

  const idExpiry = get("idExpiry");
  if (idExpiry && !isRealDate(idExpiry)) errors.idExpiry = "Use the format YYYY-MM-DD.";

  const ssn = get("ssn");
  if (ssn && !/^[A-Za-z0-9\- ]{3,40}$/.test(ssn)) {
    errors.ssn = "Enter a valid SSN or tax identification number.";
  }

  const postalCode = get("postalCode");
  if (postalCode && !/^[A-Za-z0-9\- ]{2,12}$/.test(postalCode)) {
    errors.postalCode = "Enter a valid postal or ZIP code.";
  }

  const source = get("sourceOfFunds");
  if (source && !(KYC_FUND_SOURCES as readonly string[]).includes(source)) {
    errors.sourceOfFunds = "Choose a source of funds.";
  }

  for (const key of KYC_UPLOAD_KEYS) {
    const value = get(key);
    if (!value) continue;
    if (!/^data:(image\/|application\/pdf)/.test(value)) {
      errors[key] = "Upload an image or PDF file.";
    }
  }

  return errors;
}

// ── Submission record ───────────────────────────────────────────────────────

export interface KycSubmission {
  id: string;
  status: KycStatus;
  submittedAt: number;
  reviewedAt?: number;
  /** The operator's message when the application is approved or rejected. */
  reviewNote?: string;
  /** Copied onto the record so staff screens never have to parse the row key. */
  walletAddress: string;
  username: string;
  fields: Record<string, string>;
}

export function kycToNote(submission: KycSubmission): string {
  return JSON.stringify(submission);
}

export function parseKyc(raw: unknown): KycSubmission | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const status =
      parsed.status === "approved" || parsed.status === "rejected" ? parsed.status : "pending";
    const fields: Record<string, string> = {};
    if (parsed.fields && typeof parsed.fields === "object") {
      for (const [key, value] of Object.entries(parsed.fields as Record<string, unknown>)) {
        fields[String(key).slice(0, 40)] = String(value ?? "").slice(0, 5_000_000);
      }
    }
    if (!fields.fullName) return null;
    const submittedAt = Number(parsed.submittedAt);
    const reviewedAt = Number(parsed.reviewedAt);
    return {
      id: String(parsed.id ?? "").slice(0, 64) || `kyc-${submittedAt || 0}`,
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
