import { useEffect, useState } from "react";
import { Phone, X, Loader2 } from "lucide-react";
import { useWalletSession } from "@/hooks/useWalletSession";
import { setSessionContact } from "@/lib/wallet-auth";
import { saveWalletContact } from "@/lib/wallet-contact";
import { getAccountContact } from "@/lib/account-contact.functions";

const SHOW_MS = 3000;
const HIDE_MS = 20000;

/**
 * Accounts without a linked phone number (or email) get a short reminder banner
 * that appears for 3 seconds every 20 seconds. Tapping it opens the form.
 *
 * Contact details are loaded from the account on every visit, so once a user
 * saves them they are never asked again (and on a new device they are prefilled).
 */
export default function ContactReminder() {
  const session = useWalletSession();
  const stored = (session?.contact ?? "").split("|").map((s) => s.trim());
  const storedEmail = stored.find((s) => s.includes("@")) ?? "";
  const storedPhone = stored.find((s) => s && !s.includes("@")) ?? "";

  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Server copy of the linked contact: null while it is still loading.
  const [saved, setSaved] = useState<{ phone: string; email: string } | null>(null);

  const address = session?.address ?? "";

  useEffect(() => {
    if (!address) {
      setSaved(null);
      return;
    }
    let cancelled = false;
    getAccountContact({ data: { wallet_address: address } })
      .then((row) => {
        if (cancelled) return;
        setSaved(row);
        if (row.phone) setPhone(row.phone);
        if (row.email) setValue(row.email);
        const merged = [row.phone, row.email].filter(Boolean).join(" | ");
        if (merged && merged !== session?.contact) setSessionContact(merged);
      })
      .catch(() => {
        if (!cancelled) setSaved({ phone: "", email: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [address, session?.contact]);

  const existingPhone = saved?.phone || storedPhone;
  const existingEmail = saved?.email || storedEmail;
  // Wait for the account lookup so a saved user is never nagged on arrival.
  const missing = !!session && saved !== null && (!existingPhone || !existingEmail);

  useEffect(() => {
    if (!missing || open) {
      setVisible(false);
      return;
    }
    let hideTimer: ReturnType<typeof setTimeout>;
    const cycle = () => {
      setVisible(true);
      hideTimer = setTimeout(() => setVisible(false), SHOW_MS);
    };
    const first = setTimeout(cycle, 1500);
    const interval = setInterval(cycle, HIDE_MS + SHOW_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(hideTimer);
      clearInterval(interval);
    };
  }, [missing, open]);

  if (!missing) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const p = phone.trim() || existingPhone;
    const m = value.trim() || existingEmail;
    if (!p && !m) {
      setErr("Enter a phone number and/or email address.");
      return;
    }
    if (p && !/^\+?[0-9][0-9\s\-()]{6,19}$/.test(p)) {
      setErr("Enter a valid phone number.");
      return;
    }
    if (m && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) {
      setErr("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      if (!session) return;
      await saveWalletContact(session.address, p, m);
      setSessionContact([p, m].filter(Boolean).join(" | "));
      setOpen(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not save contact details.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {visible && !open && (
        <div className="fixed inset-x-0 top-0 z-[90] flex justify-center px-3 pt-3 pointer-events-none">
          <button
            onClick={() => setOpen(true)}
            className="pointer-events-auto flex items-center gap-2 rounded-full bg-[hsl(28_95%_53%)] px-4 py-2 text-xs font-semibold text-white shadow-lg animate-in fade-in slide-in-from-top-2"
          >
            <Phone className="h-3.5 w-3.5" />
            Add a phone number and email to secure your account
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl glass p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold">Link your phone and email</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Lets support reach you and helps recover access.
                </p>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1 hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={save} className="mt-4 space-y-3">
              <label className="block text-xs text-muted-foreground">
                Phone number
                <input
                  autoFocus
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254 712 345 678"
                  className="mt-1 w-full glass rounded-lg px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
              <label className="block text-xs text-muted-foreground">
                Email address
                <input
                  type="email"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder="you@email.com"
                  className="mt-1 w-full glass rounded-lg px-3 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
              {err && <p className="text-xs text-destructive">{err}</p>}
              <button
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[image:var(--gradient-brand)] py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
