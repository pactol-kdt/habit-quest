import { REPEAT_CHALLENGE_BONUS_COINS } from "./constants";
import type { Challenge, ChallengePeriod, ShopItem } from "./types";

/**
 * Authoritative repeat-challenge payout.
 *
 * When the exclusive title is already owned, both a manual claim and an
 * automatic period rollover pay the same bonus:
 * - weekly: 6 coins
 * - monthly: 15 coins
 *
 * The previous rollover path paid 10 weekly / 25 monthly, so waiting for the
 * period to end earned more than claiming on time. The smaller in-period
 * amounts stay in force. Coins already sitting in a wallet are not rewritten.
 */
export function repeatChallengeBonusCoins(period: ChallengePeriod) {
  return period === "monthly"
    ? REPEAT_CHALLENGE_BONUS_COINS.monthly
    : REPEAT_CHALLENGE_BONUS_COINS.weekly;
}

export interface ChallengePayout {
  coins: number;
  exp: number;
  titleItemId: string | null;
  titleAlreadyOwned: boolean;
  repeatBonusCoins: number;
}

export function describeChallengePayout(
  shopItems: ShopItem[],
  challenge: Challenge,
): ChallengePayout {
  const titleItemId = challenge.reward.titleItemId;
  const titleAlreadyOwned = Boolean(
    titleItemId && shopItems.some((item) => item.id === titleItemId && item.owned),
  );
  return {
    coins: challenge.reward.coins,
    exp: challenge.reward.exp,
    titleItemId,
    titleAlreadyOwned,
    repeatBonusCoins: titleItemId && titleAlreadyOwned ? repeatChallengeBonusCoins(challenge.period) : 0,
  };
}
