import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DEFAULT_CARD_DEPOSIT_SETTINGS, type CardDepositSettings } from "@/lib/card-deposit";
import { getCardDepositSettings } from "@/lib/card-deposit.functions";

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
