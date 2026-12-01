import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  DEFAULT_CARD_DEPOSIT_SETTINGS,
  type CardAccessSource,
  type CardDepositSettings,
} from "@/lib/card-deposit";
import { getCardDepositAccess, getCardDepositSettings } from "@/lib/card-deposit.functions";

export const cardDepositSettingsKey = ["card-deposit-settings"] as const;

/** Whether card deposits currently require a verified (KYC-approved) account. */
export function useCardDepositSettings() {
  const read = useServerFn(getCardDepositSettings);
  const query = useQuery({
    queryKey: cardDepositSettingsKey,
    queryFn: () => read(),
    staleTime: 20_000,
  });
  const settings: CardDepositSettings = query.data
    ? { requireKyc: query.data.requireKyc }
    : DEFAULT_CARD_DEPOSIT_SETTINGS;
  return {
    ...query,
    settings,
    unavailable: Boolean(query.data && !query.data.available),
  };
}

export interface CardDepositAccess {
  requireKyc: boolean;
  source: CardAccessSource;
}

export function cardDepositAccessKey(address: string) {
  return ["card-deposit-access", address] as const;
}

/**
 * Whether THIS account needs KYC for a card purchase. A per-account override
 * (set from Admin / Mix Man) wins over the global policy.
 */
export function useCardDepositAccess(address: string | undefined) {
  const read = useServerFn(getCardDepositAccess);
  const query = useQuery({
    queryKey: cardDepositAccessKey(address ?? ""),
    queryFn: () => read({ data: { wallet_address: address as string } }),
    enabled: Boolean(address),
    staleTime: 20_000,
  });
  const access: CardDepositAccess = query.data
    ? { requireKyc: query.data.requireKyc, source: query.data.source }
    : { requireKyc: DEFAULT_CARD_DEPOSIT_SETTINGS.requireKyc, source: "default" };
  return {
    ...query,
    access,
    unavailable: Boolean(query.data && !query.data.available),
  };
}
