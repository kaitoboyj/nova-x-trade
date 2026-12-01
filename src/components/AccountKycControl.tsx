import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RotateCcw, ShieldCheck, ShieldOff, UserCog } from "lucide-react";
import {
  listStaffAccounts,
  setAccountKycOverride,
  type StaffAccountRow,
} from "@/lib/card-deposit.functions";
import { cn } from "@/lib/utils";

const accountsKey = ["staff-accounts"] as const;

const short = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

/**
 * Admin / Mix Man control to require, exempt, or reset the KYC gate for ONE
 * account. An account override wins over the global card-deposit policy, so a
 * single account can deposit by card without completing KYC.
 */
export function AccountKycControl() {
  const read = useServerFn(listStaffAccounts);
  const save = useServerFn(setAccountKycOverride);
  const client = useQueryClient();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  const query = useQuery({ queryKey: accountsKey, queryFn: () => read(), staleTime: 20_000 });
  const accounts = query.data ?? [];
  const current = useMemo(
    () => accounts.find((a) => a.wallet_address === selected) ?? null,
    [accounts, selected],
  );

  const apply = async (row: StaffAccountRow, requireKyc: boolean | null) => {
    setBusy(`${row.wallet_address}:${requireKyc === null ? "reset" : requireKyc ? "on" : "off"}`);
    setFeedback("");
    setFailed(false);
    try {
      await save({ data: { wallet_address: row.wallet_address, requireKyc } });
      await client.invalidateQueries({ queryKey: accountsKey });
      const who = row.username ?? short(row.wallet_address);
      setFeedback(
        requireKyc === null
          ? `KYC follows the global policy again for ${who}.`
          : requireKyc
            ? `KYC is now required for ${who}.`
            : `KYC is no longer required for ${who}.`,
      );
    } catch (error) {
      setFailed(true);
      setFeedback(error instanceof Error ? error.message : "The account setting could not be saved.");
    } finally {
      setBusy(null);
    }
  };

  const isBusy = busy !== null;

  return (
    <section className="glass rounded-xl p-4 md:p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
          <UserCog className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-sm font-semibold">Single-account KYC override</h2>
          <p className="text-[11px] text-muted-foreground">
            Exempt one account from KYC so it can deposit by card without verifying. This overrides
            the global policy above for that account only.
          </p>
        </div>
      </div>

      {query.isPending ? (
        <p className="mt-4 flex items-center gap-2 text-[11px] text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading accounts…
        </p>
      ) : query.isError ? (
        <p className="mt-4 text-[11px] text-destructive">
          Accounts could not be loaded. Unlock Admin or Mix Man and try again.
        </p>
      ) : accounts.length === 0 ? (
        <p className="mt-4 text-[11px] text-muted-foreground">No accounts found yet.</p>
      ) : (
        <>
          <div className="mt-4">
            <label className="text-[10px] uppercase tracking-widest text-muted-foreground">
              Account
            </label>
            <select
              value={selected}
              onChange={(event) => {
                setSelected(event.target.value);
                setFeedback("");
                setFailed(false);
              }}
              className="mt-1.5 h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary"
            >
              <option value="">Select an account…</option>
              {accounts.map((row) => (
                <option key={row.wallet_address} value={row.wallet_address}>
                  {(row.username ?? "Unnamed")} · {short(row.wallet_address)}
                  {row.override === false ? " — KYC off" : row.override === true ? " — KYC on" : ""}
                </option>
              ))}
            </select>
          </div>

          {current && (
            <>
              <div className="mt-4 inline-flex max-w-full flex-wrap gap-1 rounded-lg glass p-1">
                <button
                  type="button"
                  disabled={isBusy || current.override === true}
                  onClick={() => void apply(current, true)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
                    current.override === true
                      ? "bg-[image:var(--gradient-brand)] text-primary-foreground shadow-glow"
                      : "text-muted-foreground hover:bg-white/10",
                  )}
                >
                  {busy === `${current.wallet_address}:on` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  Require KYC
                </button>
                <button
                  type="button"
                  disabled={isBusy || current.override === false}
                  onClick={() => void apply(current, false)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
                    current.override === false
                      ? "bg-[image:var(--gradient-brand)] text-primary-foreground shadow-glow"
                      : "text-muted-foreground hover:bg-white/10",
                  )}
                >
                  {busy === `${current.wallet_address}:off` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldOff className="h-3.5 w-3.5" />
                  )}
                  KYC not required
                </button>
                <button
                  type="button"
                  disabled={isBusy || current.override === null}
                  onClick={() => void apply(current, null)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50",
                    current.override === null
                      ? "bg-[image:var(--gradient-brand)] text-primary-foreground shadow-glow"
                      : "text-muted-foreground hover:bg-white/10",
                  )}
                >
                  {busy === `${current.wallet_address}:reset` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  Use global default
                </button>
              </div>

              <p className="mt-3 text-[11px] text-muted-foreground">
                {current.override === null
                  ? `Follows the global policy — KYC is currently ${
                      current.requireKyc ? "required" : "not required"}.`
                  : current.requireKyc
                    ? "This account must complete KYC before it can pay by card."
                    : "This account can pay by card without completing KYC."}
              </p>
            </>
          )}
        </>
      )}

      {feedback && (
        <p className={cn("mt-3 text-[11px]", failed ? "text-destructive" : "text-success")}>
          {feedback}
        </p>
      )}
    </section>
  );
}
