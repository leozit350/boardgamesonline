// Eight interchangeable trophies (names are cosmetic; value depends only on how many you own).

import type { TrophyId } from "./types";

export const TROPHY_IDS: readonly TrophyId[] = ["submarine", "volcano", "crater", "portrait", "racehorse", "rockets", "chef", "yacht"];

export const TROPHIES: Record<TrophyId, { id: TrophyId; name: string }> = {
  submarine: { id: "submarine", name: "Private Submarine" },
  volcano: { id: "volcano", name: "Volcano Lair" },
  crater: { id: "crater", name: "Moon Crater Naming Rights" },
  portrait: { id: "portrait", name: "Twelve-Foot Self-Portrait" },
  racehorse: { id: "racehorse", name: "Racehorse Named After You" },
  rockets: { id: "rockets", name: "Vintage Rocket Collection" },
  chef: { id: "chef", name: "Celebrity Chef on Retainer" },
  yacht: { id: "yacht", name: "Diamond-Studded Yacht" },
};

export function isTrophyId(x: unknown): x is TrophyId {
  return typeof x === "string" && (TROPHY_IDS as readonly string[]).includes(x);
}
