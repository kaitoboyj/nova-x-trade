import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  BadgeCheck,
  Check,
  Clock3,
  FileText,
  Inbox,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  KYC_FIELDS,
  KYC_REVIEW_WINDOW,
  kycFieldByKey,
  type KycStatus,
  type KycSubmission,
} from "@/lib/kyc";
import { listKycSubmissions, reviewKyc } from "@/lib/kyc.functions";
import { cn } from "@/lib/utils";

type Filter = "pending" | "approved" | "rejected" | "all";

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Rejected" },
  { id: "all", label: "All" },
];

function statusBadge(status: KycStatus) {
  if (status === "approved") {
    return {
      label: "Approved",
      icon: BadgeCheck,
      className: "bg-success/10 text-success",
    };
  }
  if (status === "rejected") {
    return { label: "Rejected", icon: XCircle, className: "bg-destructive/10 text-destructive" };
  }
  return { label: "Pending", icon: Clock3, className: "bg-warning/10 text-warning" };
}

/** Identity verification review for Admin and Mix Man. */
export function KycReview() {
  const load = useServerFn(listKycSubmissions);
  const client = useQueryClient();
  const [filter, setFilter] = useState<Filter>("pending");

  const query = useQuery({
    queryKey: ["kyc-review"],
    queryFn: () => load(),
    refetchInterval: 30_000,
  });

  const items = query.data ?? [];
  const counts = useMemo(
    () => ({
      pending: items.filter((i) => i.status === "pending").length,
      approved: items.filter((i) => i.status === "approved").length,
      rejected: items.filter((i) => i.status === "rejected").length,
      all: items.length,
    }),
    [items],
  );
  const visible = useMemo(
    () => (filter === "all" ? items : items.filter((i) => i.status === filter)),
    [items, filter],
  );

  return (
    <section className="glass rounded-xl p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-sm font-semibold">Identity verification (KYC)</h2>
            <p className="text-[11px] text-muted-foreground">
              Approve or reject submitted identity documents. Review window {KYC_REVIEW_WINDOW}.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => client.invalidateQueries({ queryKey: ["kyc-review"] })}
          className="inline-flex items-center gap-1.5 rounded-lg glass px-3 py-2 text-xs font-semibold hover:bg-white/10"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", query.isFetching && "animate-spin")} />
          Refresh
        </button>
      </div>

      <div className="mt-4 inline-flex max-w-full flex-wrap gap-1 rounded-lg glass p-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition",
              filter === f.id
                ? "bg-[image:var(--gradient-brand)] text-primary-foreground shadow-glow"
                : "text-muted-foreground hover:bg-white/10",
            )}
          >
            {f.label}
            <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {query.isPending ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading applications
        </div>
      ) : query.isError ? (
        <p className="mt-4 text-sm text-destructive">
          {query.error instanceof Error
            ? query.error.message
            : "Identity applications could not be loaded."}
        </p>
      ) : visible.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-8 text-center">
          <Inbox className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            No {filter === "all" ? "" : filter} identity applications.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {visible.map((item) => (
            <KycCard
              key={item.id}
              item={item}
              onReviewed={() => client.invalidateQueries({ queryKey: ["kyc-review"] })}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function KycCard({ item, onReviewed }: { item: KycSubmission; onReviewed: () => void }) {
  const save = useServerFn(reviewKyc);
  const badge = statusBadge(item.status);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showNote, setShowNote] = useState(false);

  const rows = KYC_FIELDS.filter((field) => (item.fields[field.key] ?? "").trim());

  const decide = async (action: "approve" | "reject") => {
    setBusy(action);
    setErr(null);
    try {
      await save({
        data: { wallet_address: item.walletAddress, action, note: note.trim() || undefined },
      });
      onReviewed();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The review could not be saved.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-sm font-semibold">
              {item.username || <span className="text-muted-foreground">— no username —</span>}
            </p>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                badge.className,
              )}
            >
              <badge.icon className="h-3 w-3" />
              {badge.label}
            </span>
          </div>
          <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">
            {item.walletAddress}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            Submitted {new Date(item.submittedAt).toLocaleString()}
            {item.reviewedAt ? ` · reviewed ${new Date(item.reviewedAt).toLocaleString()}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg glass px-3 py-2 text-xs font-semibold hover:bg-white/10"
        >
          <FileText className="h-3.5 w-3.5" />
          {open ? "Hide details" : "View details"}
        </button>
      </div>

      {item.reviewNote && item.status === "rejected" && (
        <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-[11px] leading-5 text-destructive">
          {item.reviewNote}
        </p>
      )}

      {open && (
        <>
          <dl className="mt-4">
            {rows.map((field) => (
              <div
                key={field.key}
                className="flex flex-col gap-1 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
              >
                <dt className="shrink-0 text-[10px] uppercase text-muted-foreground">
                  {field.label}
                </dt>
                <dd className="min-w-0 text-xs sm:text-right">
                  <KycValue fieldKey={field.key} value={item.fields[field.key] ?? ""} />
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-4">
            {showNote ? (
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Reason for rejection (shown to the user)"
                className="w-full glass rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            ) : (
              <button
                type="button"
                onClick={() => setShowNote(true)}
                className="text-[11px] text-primary hover:underline"
              >
                + Add a note for the user
              </button>
            )}
          </div>
        </>
      )}

      {err && <p className="mt-3 text-xs text-destructive">{err}</p>}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => decide("reject")}
        >
          {busy === "reject" ? <Loader2 className="animate-spin" /> : <X />}
          Reject
        </Button>
        <Button size="sm" disabled={busy !== null} onClick={() => decide("approve")}>
          {busy === "approve" ? <Loader2 className="animate-spin" /> : <Check />}
          Approve
        </Button>
      </div>
    </div>
  );
}

function KycValue({ fieldKey, value }: { fieldKey: string; value: string }) {
  if (value.startsWith("data:image/")) {
    return (
      <a href={value} target="_blank" rel="noreferrer" className="inline-block">
        <img
          src={value}
          alt=""
          className="ml-auto h-20 w-20 rounded-md border border-border object-cover"
        />
      </a>
    );
  }
  if (value.startsWith("data:application/pdf")) {
    return (
      <a
        href={value}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 text-[11px] text-primary hover:underline"
      >
        <FileText className="h-3.5 w-3.5" /> Open PDF
      </a>
    );
  }
  const field = kycFieldByKey(fieldKey);
  return <span className="break-words">{field?.type === "select" ? value : value || "—"}</span>;
}
