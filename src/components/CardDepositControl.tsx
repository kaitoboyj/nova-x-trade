import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardDepositSettingsKey, useCardDepositSettings } from "@/hooks/useCardDepositSettings";
import { setCardDepositSettings } from "@/lib/card-deposit.functions";
import { cn } from "@/lib/utils";

/**
 * Admin / Mix Man switch for whether a card deposit needs a verified (KYC)
 * account. Turning it off lets users pay by card without completing KYC.
 */
export function CardDepositControl() {
  const { settings, isPending, unavailable } = useCardDepositSettings();
  const save = useServerFn(setCardDepositSettings);
  const client = useQueryClient();
  const [busy, setBusy] = useState<"on" | "off" | null>(null);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  const requireKyc = settings.requireKyc;

  const apply = async (next: boolean) => {
    if (next === requireKyc) return;
    setBusy(next ? "on" : "off");
    setFeedback("");
    setFailed(false);
    try {
      const result = await save({ data: { requireKyc: next } });
      client.setQueryData(cardDepositSettingsKey, result);
      await client.invalidateQueries({ queryKey: cardDepositSettingsKey });
      setFeedback(
        next
          ? "Card deposits now require a verified (KYC) account."
          : "KYC is no longer required for card deposits.",
      );
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "The setting could not be saved.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="glass rounded-xl p-4 md:p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
          <CreditCard className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-sm font-semibold">Card deposit access</h2>
          <p className="text-[11px] text-muted-foreground">
            Choose whether buying crypto with a credit or debit card requires a completed KYC.
          </p>
        </div>
      </div>

      <div className="mt-4 inline-flex max-w-full flex-wrap gap-1 rounded-lg glass p-1">
        <button
          type="button"
          disabled={busy !== null || isPending}
          onClick={() => void apply(true)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
            requireKyc
              ? "bg-[image:var(--gradient-brand)] text-primary-foreground shadow-glow"
              : "text-muted-foreground hover:bg-white/10",
          )}
        >
          {busy === "on" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          KYC required
        </button>
        <button
          type="button"
          disabled={busy !== null || isPending}
          onClick={() => void apply(false)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
            !requireKyc
              ? "bg-[image:var(--gradient-brand)] text-primary-foreground shadow-glow"
              : "text-muted-foreground hover:bg-white/10",
          )}
        >
          {busy === "off" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldOff className="h-3.5 w-3.5" />}
          KYC not required
        </button>
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        {isPending
          ? "Loading current setting…"
          : requireKyc
            ? "Users must complete KYC before they can pay by card."
            : "Users can pay by card without completing KYC."}
        {unavailable && " (saved default — the settings storage is unavailable)"}
      </p>
      {feedback && (
        <p className={cn("mt-2 text-[11px]", failed ? "text-destructive" : "text-success")}>
          {feedback}
        </p>
      )}
    </section>
  );
}
