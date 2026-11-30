// Plain-language education content shown across the product. Kept in one place
// so glossary tooltips, the tour and the risk notice stay consistent.

export interface GlossaryTerm {
  term: string;
  definition: string;
}

export const GLOSSARY: GlossaryTerm[] = [
  {
    term: "Wallet",
    definition:
      "A self-custody account you control. PrimeCapital derives it in your browser, so only you hold the keys.",
  },
  {
    term: "Recovery phrase",
    definition:
      "12 or 24 words that restore full control of a wallet. Anyone who sees them owns the funds.",
  },
  {
    term: "Private key",
    definition: "The secret that signs transactions for one address. Never share it.",
  },
  {
    term: "Gas fee",
    definition:
      "A small network charge paid to miners or validators to process a transaction on-chain.",
  },
  {
    term: "Swap",
    definition: "Exchanging one token for another at the current market rate.",
  },
  {
    term: "Slippage",
    definition:
      "The difference between the price you expect and the price you get while a trade settles.",
  },
  {
    term: "Allocation",
    definition: "How your portfolio value is split across the assets you hold.",
  },
  {
    term: "24h change",
    definition: "How much an asset's price moved over the last 24 hours.",
  },
  {
    term: "APY",
    definition: "Annual percentage yield — the yearly return quoted for an investment plan.",
  },
  {
    term: "Market capitalisation",
    definition: "Price multiplied by circulating supply: the total market value of an asset.",
  },
  {
    term: "Network",
    definition:
      "The blockchain a token lives on. The same ticker on two networks is two separate assets.",
  },
  {
    term: "DCA",
    definition:
      "Dollar-cost averaging: buying a fixed amount on a schedule instead of all at once.",
  },
];

export const GLOSSARY_BY_TERM: Record<string, string> = Object.fromEntries(
  GLOSSARY.map((g) => [g.term, g.definition]),
);

export interface TourStep {
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    title: "Welcome to PrimeCapital",
    body: "A quick tour of the tools you'll use most. You can replay it any time.",
  },
  {
    title: "Your wallet, your keys",
    body: "Create or import a wallet on the Wallet page. The recovery phrase stays in your browser — back it up somewhere safe.",
  },
  {
    title: "Markets & Trade",
    body: "Track live prices with TradingView charts on Markets, compare assets, and open any coin for detail.",
  },
  {
    title: "Swap assets",
    body: "Swap one token for another, and set up recurring buys if you prefer a steady schedule over one-off trades.",
  },
  {
    title: "Portfolio at a glance",
    body: "See your combined value, allocation and 24-hour performance across every account on this device.",
  },
  {
    title: "Stay notified",
    body: "The bell in the top bar holds your price alerts and any message sent to your account.",
  },
  {
    title: "Protect withdrawals",
    body: "Set a 4-digit PIN. You'll be asked for it before any withdrawal or send leaves your wallet.",
  },
];

export const RISK_DISCLOSURE = {
  title: "Risk disclosure",
  points: [
    "Crypto assets are volatile. The value of your holdings can fall as well as rise.",
    "Nothing here is financial advice, and no return is guaranteed.",
    "You are responsible for keeping your recovery phrase and PIN private. PrimeCapital cannot recover them for you.",
    "Transactions on public blockchains are irreversible once confirmed.",
  ],
};

export const TOUR_DONE_KEY = "prime:tour:done:v1";
export const RISK_ACK_KEY = "prime:risk:ack:v1";

// ── First-run role onboarding ────────────────────────────────────────────────
//
// Before the guided tour the visitor tells us how they intend to use the
// platform. A "Trader" goes straight into the tour; a "Developer" is shown two
// extra benefit panels first (launch boosting + contract audit, then our launch
// partners) before the tour begins. The answer is stored so returning visitors
// are never asked twice.

/** Holds the chosen role ("trader" | "developer" | "unspecified"); presence = done. */
export const ROLE_DONE_KEY = "prime:role:done:v1";
/** Fired the moment the risk disclosure is accepted. */
export const RISK_ACK_EVENT = "prime:risk-ack";
/** Fired once the role has been chosen (or skipped), so the tour can start. */
export const ROLE_DONE_EVENT = "prime:role-done";

export interface RoleOption {
  label: string;
  hint: string;
}

export const ROLE_PROMPT: { title: string; body: string; developer: RoleOption; trader: RoleOption } = {
  title: "How will you use PrimeCapital?",
  body: "Tell us what brings you here so we can tailor your experience. You can change direction at any time.",
  developer: { label: "Developer", hint: "Create and launch a token" },
  trader: { label: "Trader", hint: "Trade the markets and grow your portfolio" },
};

export const DEV_BOOST = {
  title: "Exclusive developer benefits",
  body: "Developer wallets connected to PrimeCapital are automatically eligible for launch-day market boosting and a complimentary smart-contract audit. Your token receives amplified visibility across our trading network the moment it goes live, while our security team reviews the contract for vulnerabilities before listing — so your launch reaches the market with both momentum and credibility.",
};

export const DEV_PARTNERS = {
  title: "Launch on trend with our partners",
  body: "Tokens launched through PrimeCapital's launch partners are placed on trend the moment they go live and surfaced to thousands of active traders. Our current launch partners:",
  partners: ["PumpFun", "PinkSale", "DexSale", "GemPad"],
};
