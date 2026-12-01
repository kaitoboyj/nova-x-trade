import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useWalletSession } from "@/hooks/useWalletSession";
import { useCardDepositSettings } from "@/hooks/useCardDepositSettings";
import { getMyKyc } from "@/lib/kyc.functions";
import { submitCardDeposit } from "@/lib/card-deposit.functions";
import {
  CARD_DEPOSIT_FIELDS,
  CARD_DEPOSIT_REVIEW_WINDOW,
  validateCardDepositValues,
  type CardDepositField,
} from "@/lib/card-deposit";
import { cn } from "@/lib/utils";

type Step = "method" | "crypto" | "card" | "submitted";

interface DepositButtonProps {
  className?: string;
  variant?: "default" | "outline";
  size?: "default" | "sm";
  label?: string;
}

/** A "Deposit" button that opens the crypto / credit-card deposit flow. */
export function DepositButton({
  className,
  variant = "default",
  size = "default",
  label = "Deposit",
}: DepositButtonProps) {
  const session = useWalletSession();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant={variant} size={size} className={className} onClick={() => setOpen(true)}>
        <Wallet />
        {label}
      </Button>
      {open && (
        <DepositDialog
          open={open}
          onOpenChange={setOpen}
          address={session?.address ?? ""}
          username={session?.username ?? ""}
          addresses={session?.wallet?.addresses ?? []}
        />
      )}
    </>
  );
}

function DepositDialog({
  open,
  onOpenChange,
  address,
  username,
  addresses,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  address: string;
  username: string;
  addresses: Array<{ chain: string; name: string; address: string }>;
}) {
  const [step, setStep] = useState<Step>("method");
  const readKyc = useServerFn(getMyKyc);
  const saveCard = useServerFn(submitCardDeposit);
  const settingsQuery = useCardDepositSettings();
  const requireKyc = settingsQuery.settings.requireKyc;

  const kyc = useQuery({
    queryKey: ["kyc", address],
    queryFn: () => readKyc({ data: { wallet_address: address } }),
    enabled: open && Boolean(address) && requireKyc,
  });
  const kycApproved = kyc.data?.kyc?.status === "approved";
  const kycBlocked = requireKyc && kyc.isPending;
  const needsKyc = requireKyc && !kyc.isPending && !kycApproved;

  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [copied, setCopied] = useState("");

  const setValue = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  };

  const submitCard = async () => {
    const problems = validateCardDepositValues(values);
    setAttempted(true);
    setErrors(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      document
        .querySelector(`[data-deposit-field="${first}"]`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setSaveError("");
    setSubmitting(true);
    try {
      await saveCard({ data: { wallet_address: address, username, fields: values } });
      setStep("submitted");
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Your card details could not be submitted.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const copyAddress = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
    } catch {
      setCopied("");
    }
  };

  const invalidCount = Object.values(errors).filter(Boolean).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {step === "method" && (
          <>
            <DialogTitle>Deposit funds</DialogTitle>
            <DialogDescription>
              Choose how you want to add funds to your {username || "account"}.
            </DialogDescription>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setStep("crypto")}
                className="lift-card flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-4 text-left"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Wallet className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold">Crypto</span>
                <span className="text-[11px] leading-5 text-muted-foreground">
                  Send crypto to your own wallet addresses on every supported network.
                </span>
              </button>
              <button
                type="button"
                onClick={() => setStep("card")}
                className="lift-card flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-4 text-left"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <CreditCard className="h-5 w-5" />
                </span>
                <span className="text-sm font-semibold">Credit card</span>
                <span className="text-[11px] leading-5 text-muted-foreground">
                  Buy crypto instantly with a credit or debit card. Requires a verified account.
                </span>
              </button>
            </div>
          </>
        )}

        {step === "crypto" && (
          <>
            <button
              type="button"
              onClick={() => setStep("method")}
              className="inline-flex w-fit items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
            <DialogTitle>Deposit crypto</DialogTitle>
            <DialogDescription>
              Send only the matching asset on the correct network. Never share your recovery phrase.
            </DialogDescription>
            {addresses.length === 0 ? (
              <div className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                Open a wallet to get deposit addresses.
                <div className="mt-3">
                  <Button asChild size="sm">
                    <Link to="/wallet" onClick={() => onOpenChange(false)}>
                      <Wallet /> Open wallet
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {addresses.map((a) => (
                  <div
                    key={`${a.chain}-${a.address}`}
                    className="rounded-lg border border-border bg-card p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{a.name}</span>
                        <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {a.chain}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyAddress(a.address)}
                        className="inline-flex items-center gap-1.5 text-[11px] text-primary hover:underline"
                      >
                        {copied === a.address ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-2 break-all rounded-md border border-border bg-surface p-2 font-mono text-[11px]">
                      {a.address}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {step === "card" && (
          <>
            <button
              type="button"
              onClick={() => setStep("method")}
              className="inline-flex w-fit items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>

            {kycBlocked ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="text-xs text-muted-foreground">
                  Checking your verification status…
                </p>
              </div>
            ) : needsKyc ? (
              <>
                <DialogTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" /> Verification required
                </DialogTitle>
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-[12px] leading-6 text-foreground">
                  You must complete identity verification (KYC) before you can pay with a credit
                  card. Until your identity is verified, card purchases are not available.
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button asChild className="flex-1">
                    <Link to="/kyc" onClick={() => onOpenChange(false)}>
                      Complete KYC
                      <ArrowRight />
                    </Link>
                  </Button>
                  <Button variant="outline" onClick={() => setStep("crypto")}>
                    <Wallet /> Pay with crypto instead
                  </Button>
                </div>
              </>
            ) : (
              <>
                <DialogTitle className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-primary" /> Pay with card
                </DialogTitle>
                <DialogDescription>
                  Enter your card and billing details. Everything is required and your purchase is
                  reviewed before it is credited.
                </DialogDescription>
                <div className="grid gap-4 sm:grid-cols-2">
                  {CARD_DEPOSIT_FIELDS.map((field) => (
                    <CardField
                      key={field.key}
                      field={field}
                      value={values[field.key] ?? ""}
                      error={errors[field.key]}
                      onChange={(next) => setValue(field.key, next)}
                    />
                  ))}
                </div>

                {attempted && invalidCount > 0 && (
                  <p className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[11px] leading-5 text-destructive">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {invalidCount === 1
                      ? "1 field needs attention."
                      : `${invalidCount} fields need attention.`}{" "}
                    Fill in every field to continue.
                  </p>
                )}
                {saveError && (
                  <p className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-[11px] leading-5 text-destructive">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {saveError}
                  </p>
                )}

                <Button className="w-full" disabled={submitting} onClick={submitCard}>
                  {submitting ? (
                    <>
                      <Loader2 className="animate-spin" /> Submitting…
                    </>
                  ) : (
                    <>
                      <CreditCard /> Submit purchase
                      <ArrowRight />
                    </>
                  )}
                </Button>
                <p className="text-[10px] leading-5 text-muted-foreground">
                  Review takes {CARD_DEPOSIT_REVIEW_WINDOW}. You will be notified once it is
                  approved.
                </p>
              </>
            )}
          </>
        )}

        {step === "submitted" && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center gap-4 py-4 text-center"
          >
            <span className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Loader2 className="h-10 w-10 animate-spin motion-reduce:animate-none" />
            </span>
            <h2 className="font-display text-lg font-semibold">Payment under review</h2>
            <p className="max-w-md text-xs leading-6 text-muted-foreground">
              Your card details were received and are being reviewed. It will take{" "}
              <b className="text-foreground">{CARD_DEPOSIT_REVIEW_WINDOW}</b> to approve your
              purchase. You will be notified once it has been confirmed.
            </p>
            <span className="rounded-full bg-warning/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-warning">
              Review window {CARD_DEPOSIT_REVIEW_WINDOW}
            </span>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CardField({
  field,
  value,
  error,
  onChange,
}: {
  field: CardDepositField;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const id = `dep-${field.key}`;
  const invalid = Boolean(error);
  const numeric = ["amount", "cardNumber", "expiry", "cvc", "postalCode"].includes(field.key);
  return (
    <div className={cn("min-w-0", field.wide && "sm:col-span-2")} data-deposit-field={field.key}>
      <Label htmlFor={id} className="flex flex-wrap items-center gap-1.5 text-xs">
        {field.label}
        <span className="text-primary">*</span>
      </Label>
      <Input
        id={id}
        type="text"
        inputMode={numeric ? "numeric" : "text"}
        autoComplete="off"
        value={value}
        placeholder={field.placeholder}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
        className={cn("mt-1.5 text-sm", invalid && "border-destructive")}
      />
      {error ? (
        <p className="mt-1.5 flex items-start gap-1.5 text-[10px] leading-4 text-destructive">
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
          {error}
        </p>
      ) : (
        field.hint && (
          <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">{field.hint}</p>
        )
      )}
    </div>
  );
}
