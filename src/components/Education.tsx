import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  BookOpen,
  Check,
  Code2,
  HelpCircle,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import {
  DEV_BOOST,
  DEV_PARTNERS,
  GLOSSARY,
  GLOSSARY_BY_TERM,
  RISK_ACK_EVENT,
  RISK_ACK_KEY,
  RISK_DISCLOSURE,
  ROLE_DONE_EVENT,
  ROLE_DONE_KEY,
  ROLE_PROMPT,
  TOUR_DONE_KEY,
  TOUR_STEPS,
} from "@/lib/education";
import { Branded } from "@/components/BrandText";

/** Safe localStorage read — never throws in locked-down browsers. */
function hasFlag(key: string): boolean {
  try {
    return Boolean(localStorage.getItem(key));
  } catch {
    return false;
  }
}

/** Write a localStorage flag, ignoring storage errors. */
function setFlag(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

/** Inline glossary term: hover/focus shows the plain-language definition. */
export function Term({ children }: { children: string }) {
  const definition = GLOSSARY_BY_TERM[children];
  const [open, setOpen] = useState(false);
  if (!definition) return <>{children}</>;
  return (
    <span className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center gap-0.5 border-b border-dotted border-primary/60 text-foreground"
      >
        {children}
        <HelpCircle className="h-3 w-3 text-primary" />
      </button>
      {open && (
        <span className="absolute bottom-full left-1/2 z-50 mb-1.5 block w-56 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-md border border-border bg-popover p-2 text-left text-[11px] leading-relaxed text-popover-foreground shadow-elev">
          {definition}
        </span>
      )}
    </span>
  );
}

/** First-run guided tour. Replayable from the footer or by clearing the flag. */
export function OnboardingTour() {
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const start = () => {
      if (!hasFlag(TOUR_DONE_KEY)) {
        timer = window.setTimeout(() => setStep(0), 1200);
      }
    };
    // The role selection always comes first; wait for it before the tour runs.
    if (hasFlag(ROLE_DONE_KEY)) {
      start();
      return () => {
        if (timer) window.clearTimeout(timer);
      };
    }
    const onRole = () => start();
    window.addEventListener(ROLE_DONE_EVENT, onRole);
    return () => {
      window.removeEventListener(ROLE_DONE_EVENT, onRole);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const finish = () => {
    setFlag(TOUR_DONE_KEY, new Date().toISOString());
    setStep(null);
  };

  if (step === null) return null;
  const current = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[118] flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-elev">
        <div className="mb-3 flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
            <BookOpen className="h-3.5 w-3.5" /> Tour {step + 1}/{TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={finish}
            aria-label="Close tour"
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h3 className="font-display text-lg font-semibold text-foreground">
          <Branded text={current.title} />
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          <Branded text={current.body} />
        </p>

        <div className="mt-5 flex items-center justify-between gap-2">
          <div className="flex gap-1">
            {TOUR_STEPS.map((_, i) => (
              <span
                key={i}
                className={
                  "h-1.5 w-1.5 rounded-full " + (i === step ? "bg-primary" : "bg-border")
                }
              />
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={finish}
              className="rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={() => (last ? finish() : setStep(step + 1))}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
            >
              {last ? "Got it" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * First-run role selection, shown once before the tour. The visitor chooses
 * "Trader" (straight into the tour) or "Developer" (two extra launch-benefit
 * panels, then the tour).
 */
export function OnboardingRole() {
  const [stage, setStage] = useState<"hidden" | "role" | "boost" | "partners">("hidden");

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const reveal = () => {
      if (cancelled) return;
      if (hasFlag(ROLE_DONE_KEY) || hasFlag(TOUR_DONE_KEY)) return;
      timer = window.setTimeout(() => {
        if (!cancelled) setStage("role");
      }, 900);
    };
    // The risk disclosure is acknowledged first; ask for the role after it.
    if (hasFlag(RISK_ACK_KEY)) {
      reveal();
    } else {
      window.addEventListener(RISK_ACK_EVENT, reveal);
    }
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(RISK_ACK_EVENT, reveal);
    };
  }, []);

  const complete = (role: "developer" | "trader" | "unspecified") => {
    setFlag(ROLE_DONE_KEY, role);
    setStage("hidden");
    // Let the guided tour know it may now start.
    window.dispatchEvent(new Event(ROLE_DONE_EVENT));
  };

  if (stage === "hidden") return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-elev">
        {stage === "role" && (
          <>
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
                <Rocket className="h-3.5 w-3.5" /> Get started
              </span>
              <button
                type="button"
                onClick={() => complete("unspecified")}
                aria-label="Skip"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h3 className="font-display text-lg font-semibold text-foreground">
              <Branded text={ROLE_PROMPT.title} />
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              <Branded text={ROLE_PROMPT.body} />
            </p>
            <div className="mt-5 space-y-2">
              <RoleButton
                icon={<Code2 className="h-5 w-5" />}
                label={ROLE_PROMPT.developer.label}
                hint={ROLE_PROMPT.developer.hint}
                onClick={() => setStage("boost")}
              />
              <RoleButton
                icon={<TrendingUp className="h-5 w-5" />}
                label={ROLE_PROMPT.trader.label}
                hint={ROLE_PROMPT.trader.hint}
                onClick={() => complete("trader")}
              />
            </div>
          </>
        )}

        {stage === "boost" && (
          <>
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
              <ShieldCheck className="h-3.5 w-3.5" /> Developer
            </span>
            <h3 className="mt-3 font-display text-lg font-semibold text-foreground">
              <Branded text={DEV_BOOST.title} />
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              <Branded text={DEV_BOOST.body} />
            </p>
            <button
              type="button"
              onClick={() => setStage("partners")}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
            >
              Next <ArrowRight className="h-4 w-4" />
            </button>
          </>
        )}

        {stage === "partners" && (
          <>
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
              <Rocket className="h-3.5 w-3.5" /> Launch partners
            </span>
            <h3 className="mt-3 font-display text-lg font-semibold text-foreground">
              <Branded text={DEV_PARTNERS.title} />
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              <Branded text={DEV_PARTNERS.body} />
            </p>
            <ul className="mt-3 space-y-2">
              {DEV_PARTNERS.partners.map((p) => (
                <li
                  key={p}
                  className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground"
                >
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="font-medium">{p}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => complete("developer")}
              className="mt-5 w-full rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
            >
              Continue
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Large choice button used by the role onboarding. */
function RoleButton({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="lift-card group flex w-full items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
    </button>
  );
}

/** Risk disclosure shown once per device, before the tour. */
export function RiskDisclosure() {
  const [mounted, setMounted] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (!hasFlag(RISK_ACK_KEY)) setShow(true);
  }, []);

  const accept = () => {
    setFlag(RISK_ACK_KEY, new Date().toISOString());
    setShow(false);
    // Let the role-selection popup know it may now appear.
    window.dispatchEvent(new Event(RISK_ACK_EVENT));
  };

  if (!mounted || !show) return null;

  return createPortal(
    <div className="fixed inset-0 z-[119] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-elev">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
          <ShieldAlert className="h-4 w-4 text-primary" /> <Branded text={RISK_DISCLOSURE.title} />
        </h3>
        <ul className="mt-3 space-y-2">
          {RISK_DISCLOSURE.points.map((p) => (
            <li key={p} className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span><Branded text={p} /></span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={accept}
          className="mt-5 w-full rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
        >
          I understand
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Full glossary list for the how-it-works page. */
export function GlossaryList() {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {GLOSSARY.map((g) => (
        <div key={g.term} className="rounded-lg border border-border bg-card p-3">
          <dt className="text-sm font-semibold text-foreground">{g.term}</dt>
          <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
            <Branded text={g.definition} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
