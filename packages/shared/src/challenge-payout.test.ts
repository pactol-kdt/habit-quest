import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { REPEAT_CHALLENGE_BONUS_COINS } from "./constants.ts";
import { resolvePersistentGameState } from "./game-resolution.ts";
import { applyClaimChallengeReward } from "./reward-claim-mutations.ts";
import { createSeedData } from "./seed.ts";
import type { Challenge } from "./types.ts";

function readyChallenge(challenge: Challenge, ownedTitle: boolean, data = createSeedData()) {
  const next = {
    ...data,
    shopItems: data.shopItems.map((item) =>
      item.id === challenge.reward.titleItemId ? { ...item, owned: ownedTitle || item.owned } : item,
    ),
    challenges: data.challenges.map((entry) =>
      entry.id === challenge.id
        ? { ...entry, completed: true, claimed: false, progress: entry.target }
        : entry,
    ),
  };
  return next;
}

describe("repeat challenge payout", () => {
  it("pays the same weekly repeat bonus for a manual claim and a rollover claim", () => {
    const seed = createSeedData();
    const weekly = seed.challenges.find((entry) => entry.period === "weekly");
    assert.ok(weekly);
    const manual = applyClaimChallengeReward(readyChallenge(weekly, true, seed), weekly.id);
    assert.equal(manual.ok, true);
    if (!manual.ok) {
      return;
    }
    assert.equal(
      manual.floatingRewards.find((reward) => /repeat/i.test(reward.label))?.value,
      REPEAT_CHALLENGE_BONUS_COINS.weekly,
    );

    const prepared = readyChallenge(weekly, true, seed);
    const stale = {
      ...prepared,
      challenges: prepared.challenges.map((entry) =>
        entry.id === weekly.id
          ? { ...entry, startsAt: "2020-01-06", endsAt: "2020-01-12" }
          : entry,
      ),
    };
    const rolled = resolvePersistentGameState(stale, { today: "2026-01-07" });
    assert.equal(
      rolled.floatingRewards.find((reward) => /repeat/i.test(reward.label))?.value,
      REPEAT_CHALLENGE_BONUS_COINS.weekly,
    );
    const again = resolvePersistentGameState(rolled.data, { today: "2026-01-07" });
    assert.equal(
      again.floatingRewards.some((reward) => /repeat|contract/i.test(reward.label)),
      false,
    );
    assert.equal(again.data.wallet.totalCoins, rolled.data.wallet.totalCoins);
  });

  it("pays 15 coins for a repeat monthly claim and refuses a second claim", () => {
    const seed = createSeedData();
    const monthly = seed.challenges.find((entry) => entry.period === "monthly");
    assert.ok(monthly);
    const first = applyClaimChallengeReward(readyChallenge(monthly, true, seed), monthly.id);
    assert.equal(first.ok, true);
    if (!first.ok) {
      return;
    }
    assert.equal(
      first.floatingRewards.find((reward) => /repeat/i.test(reward.label))?.value,
      REPEAT_CHALLENGE_BONUS_COINS.monthly,
    );
    const second = applyClaimChallengeReward(first.data, monthly.id);
    assert.equal(second.ok, false);
  });
});
