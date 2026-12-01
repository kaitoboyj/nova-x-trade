import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  FileText,
  IdCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { Brand } from "@/components/BrandText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWalletSession } from "@/hooks/useWalletSession";
import { getMyKyc, submitKyc } from "@/lib/kyc.functions";
import { cn } from "@/lib/utils";
import {
  KYC_FIELD_GROUPS,
  KYC_REQUIRED_KEYS,
  KYC_REVIEW_WINDOW,
  validateKycValues,
  type KycField,
  type KycFieldGroup,
  type KycSubmission,
} from "@/lib/kyc";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

type Step = "form" | "submitting" | "done";

export const Route = createFileRoute("/kyc")({
  head: () => ({
    meta: [
      { title: "Identity verification — PrimeCapital" },
      {
        name: "description",
        content:
          "Verify your identity to unlock full trading and withdrawals on PrimeCapital. Upload your government ID, tax identifier and photo for review.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: KycPage,
});

const GROUP_ICONS: Record<KycFieldGroup["id"], typeof IdCard> = {
  identity: IdCard,
  tax: ShieldCheck,
  documents: FileText,
};

function KycPage() {
  const session = useWalletSession();
  const address = session?.address ?? "";
  const client = useQueryClient();

  const readKyc = useServerFn(getMyKyc);
  const saveKyc = useServerFn(submitKyc);
  const existing = useQuery({
    queryKey: ["kyc", address],
    queryFn: () => readKyc({ data: { wallet_address: address } }),
    enabled: Boolean(address),
  });

  const [step, setStep] = useState<Step>("form");
  const [values, setValues] = useState<Record<string, string>>({});
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const [saveError, setSaveError] = useState("");

  const kyc = existing.data?.kyc ?? null;
  const pending = kyc?.status === "pending";
  const approved = kyc?.status === "approved";
  const rejected = kyc?.status === "rejected";

  // Rejection re-opens the form with what was previously submitted so the user
  // only has to fix what was wrong.
  useEffect(() => {
    if (!rejected || !kyc || prefilledFrom === kyc.id) return;
    setValues(kyc.fields ?? {});
    setPrefilledFrom(kyc.id);
  }, [rejected, kyc, prefilledFrom]);

  const setValue = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  };

  const missingRequired = useMemo(
    () => KYC_REQUIRED_KEYS.filter((key) => !(values[key] ?? "").trim()),
    [values],
  );

  const submit = async () => {
    const problems = validateKycValues(values);
    setAttempted(true);
    setErrors(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      document
        .querySelector(`[data-field="${first}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setSaveError("");
    setStep("submitting");
    try {
      const result = await saveKyc({
        data: { wallet_address: address, username: session?.username ?? "", fields: values },
      });
      client.setQueryData(["kyc", address], { kyc: result.kyc, available: true });
      setStep("done");
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Your documents could not be submitted.",
      );
      setStep("form");
    }
  };

  const showForm = step === "form" && !pending && !approved;
  const invalidCount = Object.values(errors).filter(Boolean).length;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <header>
        <p className="text-[10px] uppercase text-primary">
          <Brand /> <span className="text-muted-foreground">/ Identity verification</span>
        </p>
        <h1 className="mt-3 font-display text-2xl font-semibold sm:text-3xl">
          Verify your identity<span className="text-primary">.</span>
        </h1>
        <p className="mt-2 text-xs leading-6 text-muted-foreground">
          To keep the platform compliant and your account secure, we verify every trader&apos;s
          identity before enabling full trading and withdrawals. Your documents are handled
          confidentially and are used only for verification.
        </p>
      </header>

      {!address ? (
        <NoWallet />
      ) : (
        <>
          {approved && <ApprovedPanel kyc={kyc} />}
          {(pending || step === "submitting" || step === "done") && !approved && (
            <UnderReviewPanel submitting={step === "submitting"} />
          )}
          {rejected && showForm && (
            <div className="mt-6 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-[11px] leading-5 text-destructive">
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                <b>Your previous submission was not approved.</b>
                {kyc?.reviewNote ? ` ${kyc.reviewNote}` : ""} Please check the details below and
                submit again.
              </span>
            </div>
          )}

          {showForm && (
            <>
              {KYC_FIELD_GROUPS.map((group) => {
                const Icon = GROUP_ICONS[group.id];
                return (
                  <section
                    key={group.id}
                    className="mt-6 rounded-lg border border-border bg-card p-4 sm:p-6"
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10">
                        <Icon className="h-4 w-4 text-primary" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold">{group.title}</h2>
                        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                          {group.hint}
                        </p>
                      </div>
                    </div>
                    <div className="mt-5 grid gap-4 sm:grid-cols-2">
                      {group.fields.map((field) => (
                        <KycFieldControl
                          key={field.key}
                          field={field}
                          value={values[field.key] ?? ""}
                          error={errors[field.key]}
                          onChange={(next) => setValue(field.key, next)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}

              <div className="mt-6 rounded-lg border border-border bg-card p-4 sm:p-6">
                {attempted && invalidCount > 0 && (
                  <p
                    role="alert"
                    className="mb-4 flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[11px] leading-5 text-destructive"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {invalidCount === 1
                      ? "1 field needs attention. "
                      : `${invalidCount} fields need attention. `}
                    {missingRequired.length > 0
                      ? `${missingRequired.length} required ${
                          missingRequired.length === 1 ? "field is" : "fields are"
                        } still empty.`
                      : "Correct the highlighted fields to continue."}
                  </p>
                )}
                {saveError && (
                  <p className="mb-4 flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[11px] leading-5 text-destructive">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {saveError}
                  </p>
                )}
                <p className="text-[11px] leading-5 text-muted-foreground">
                  Submitting confirms the details and documents are genuine and belong to you. Once
                  received, review takes {KYC_REVIEW_WINDOW}.
                </p>
                <Button
                  className="mt-4 w-full"
                  disabled={step === "submitting"}
                  onClick={submit}
                >
                  {rejected ? (
                    <>
                      <RefreshCw />
                      Resubmit for verification
                    </>
                  ) : (
                    <>
                      <ShieldCheck />
                      Submit for verification
                      <ArrowUpRight />
                    </>
                  )}
                </Button>
              </div>
            </>
          )}

          {!approved && !pending && step === "done" && kyc && (
            <section className="mt-6 rounded-lg border border-border bg-card p-5 sm:p-6">
              <SubmittedDetails submission={kyc} />
            </section>
          )}
        </>
      )}
    </main>
  );
}

function NoWallet() {
  return (
    <section className="mt-6 rounded-lg border border-border bg-card p-6 text-center sm:p-10">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-primary/10">
        <Wallet className="h-6 w-6 text-primary" />
      </span>
      <h2 className="mt-4 font-display text-xl font-semibold">Open a wallet to continue</h2>
      <p className="mx-auto mt-2 max-w-md text-xs leading-6 text-muted-foreground">
        Identity verification is linked to your <Brand /> account, so a wallet is required before
        you can submit your documents.
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button asChild>
          <Link to="/wallet">
            <Wallet />
            Open wallet
            <ArrowUpRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}

/**
 * The circular spinner the user sees after uploading: a round loading icon with
 * the review time underneath, exactly as promised on the page.
 */
function UnderReviewPanel({ submitting }: { submitting: boolean }) {
  return (
    <section
      role="status"
      aria-live="polite"
      className="mt-8 flex flex-col items-center gap-4 rounded-lg border border-border bg-card p-6 text-center sm:p-10"
    >
      <span className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Loader2 className="h-10 w-10 animate-spin motion-reduce:animate-none" />
      </span>
      <h1 className="break-words font-display text-xl font-semibold">
        {submitting ? "Submitting your documents…" : "Documents under review"}
      </h1>
      <p className="max-w-md break-words text-xs leading-6 text-muted-foreground">
        {submitting
          ? "Encrypting and sending your files to our verification team."
          : "Your identity documents were received successfully."}{" "}
        It will take <b className="text-foreground">{KYC_REVIEW_WINDOW}</b> for your documents to be
        reviewed. You can keep using your account while the review is in progress.
      </p>
      <span className="rounded-full bg-warning/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-warning">
        Review window {KYC_REVIEW_WINDOW}
      </span>
    </section>
  );
}

function ApprovedPanel({ kyc }: { kyc: KycSubmission | null }) {
  return (
    <section className="mt-8 flex flex-col items-center gap-4 rounded-lg border border-border bg-card p-6 text-center sm:p-10">
      <span className="flex h-20 w-20 items-center justify-center rounded-full bg-success/10 text-success">
        <BadgeCheck className="h-10 w-10" />
      </span>
      <h1 className="break-words font-display text-xl font-semibold">
        Identity verified<span className="text-primary">.</span>
      </h1>
      <p className="max-w-md break-words text-xs leading-6 text-muted-foreground">
        Your identity has been approved. Full trading and withdrawals are now available on your
        account.
      </p>
      {kyc?.reviewedAt ? (
        <p className="text-[10px] text-muted-foreground">
          Approved {new Date(kyc.reviewedAt).toLocaleString()}
        </p>
      ) : null}
      <div className="flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center">
        <Button asChild>
          <Link to="/wallet">
            <Wallet />
            Go to wallet
            <ArrowUpRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}

/** A read-only summary of everything that was submitted. */
function SubmittedDetails({ submission }: { submission: KycSubmission }) {
  const rows = KYC_FIELD_GROUPS.flatMap((group) => group.fields).filter(
    (field) => (submission.fields[field.key] ?? "").trim(),
  );
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">What you submitted</h2>
        <span className="rounded-md bg-warning/10 px-2 py-1 text-[10px] font-semibold uppercase text-warning">
          Pending review
        </span>
      </div>
      <dl className="mt-4">
        {rows.map((field) => {
          const value = submission.fields[field.key] ?? "";
          return (
            <div
              key={field.key}
              className="flex flex-col gap-1 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
            >
              <dt className="shrink-0 text-[10px] uppercase text-muted-foreground">
                {field.label}
              </dt>
              <dd className="min-w-0 text-xs sm:text-right">
                {field.type === "upload" ? (
                  <UploadPreview value={value} />
                ) : (
                  <span className="break-words">{value}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function UploadPreview({ value }: { value: string }) {
  if (value.startsWith("data:image/")) {
    return (
      <img
        src={value}
        alt=""
        className="ml-auto h-16 w-16 rounded-md border border-border object-cover"
      />
    );
  }
  if (value.startsWith("data:application/pdf")) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <FileText className="h-3.5 w-3.5" /> PDF uploaded
      </span>
    );
  }
  return <span className="text-[11px] text-muted-foreground">—</span>;
}

function KycFieldControl({
  field,
  value,
  error,
  onChange,
}: {
  field: KycField;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const id = `kyc-${field.key}`;
  const invalid = Boolean(error);
  return (
    <div className={cn("min-w-0", field.wide && "sm:col-span-2")} data-field={field.key}>
      <Label htmlFor={id} className="flex flex-wrap items-center gap-1.5 text-xs">
        {field.label}
        {field.required ? (
          <span className="text-primary">*</span>
        ) : (
          <span className="text-[10px] font-normal text-muted-foreground">optional</span>
        )}
      </Label>
      <div className="mt-1.5">
        {field.type === "upload" ? (
          <UploadField field={field} value={value} invalid={invalid} onChange={onChange} />
        ) : field.type === "select" ? (
          <select
            id={id}
            value={value}
            aria-invalid={invalid}
            onChange={(event) => onChange(event.target.value)}
            className={cn(
              "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              invalid && "border-destructive",
            )}
          >
            <option value="" className="bg-background">
              {field.placeholder}
            </option>
            {(field.options ?? []).map((option) => (
              <option key={option} value={option} className="bg-background">
                {option}
              </option>
            ))}
          </select>
        ) : (
          <Input
            id={id}
            type="text"
            value={value}
            placeholder={field.placeholder}
            aria-invalid={invalid}
            onChange={(event) => onChange(event.target.value)}
            className={cn("text-sm", invalid && "border-destructive")}
          />
        )}
      </div>
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-[10px] leading-4 text-destructive">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
          {error}
        </p>
      ) : (
        field.hint &&
        field.type !== "upload" && (
          <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">{field.hint}</p>
        )
      )}
    </div>
  );
}

function UploadField({
  field,
  value,
  invalid,
  onChange,
}: {
  field: KycField;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const isImage = value.startsWith("data:image/");
  const isPdf = value.startsWith("data:application/pdf");
  const uploaded = isImage || isPdf;
  return (
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface">
        {isImage ? (
          <img src={value} alt="" className="h-full w-full object-cover" />
        ) : isPdf ? (
          <span className="text-[10px] font-semibold uppercase text-muted-foreground">PDF</span>
        ) : (
          <Upload className="h-5 w-5 text-muted-foreground" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">
          {uploaded ? (isPdf ? "PDF document uploaded" : "Image uploaded") : field.placeholder}
        </p>
        {field.hint && (
          <p className="mt-1 text-[10px] leading-4 text-muted-foreground">{field.hint}</p>
        )}
        {invalid && (
          <p className="mt-1 flex items-start gap-1.5 text-[10px] leading-4 text-destructive">
            <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
            Upload a valid file.
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileRef.current?.click()}
          >
            <Upload />
            {uploaded ? "Replace file" : "Upload file"}
          </Button>
          {uploaded && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="text-[11px] text-muted-foreground hover:text-destructive"
            >
              Remove
            </button>
          )}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={field.accept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (file.size > MAX_UPLOAD_BYTES) {
            onChange("");
            event.target.value = "";
            return;
          }
          const reader = new FileReader();
          reader.onload = () => onChange(typeof reader.result === "string" ? reader.result : "");
          reader.readAsDataURL(file);
        }}
      />
    </div>
  );
}
