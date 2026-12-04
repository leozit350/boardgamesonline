// Word list for the Alphabet Chain: four money-and-business words per letter.

export const CHAIN_WORDS: Record<string, readonly string[]> = {
  A: ["asset", "audit", "annuity", "auction"],
  B: ["bonus", "broker", "bailout", "budget"],
  C: ["capital", "commission", "coupon", "credit"],
  D: ["dividend", "debenture", "deficit", "discount"],
  E: ["equity", "escrow", "earnings", "expense"],
  F: ["fortune", "futures", "franchise", "fee"],
  G: ["gold", "gain", "guarantee", "gross"],
  H: ["hedge", "holding", "haggle", "headhunter"],
  I: ["interest", "invoice", "index", "inflation"],
  J: ["jackpot", "junk bond", "joint venture", "jet set"],
  K: ["kickback", "kitty", "know-how", "keynote"],
  L: ["ledger", "loan", "liquidity", "lease"],
  M: ["merger", "margin", "mortgage", "monopoly"],
  N: ["net worth", "nest egg", "nickel", "negotiation"],
  O: ["option", "overhead", "outlay", "offshore"],
  P: ["portfolio", "profit", "pension", "premium"],
  Q: ["quarterly", "quota", "quorum", "quote"],
  R: ["revenue", "royalty", "rebate", "refund"],
  S: ["stock", "salary", "subsidy", "surplus"],
  T: ["tycoon", "tariff", "treasury", "takeover"],
  U: ["underwriter", "upturn", "utility", "unicorn"],
  V: ["venture", "vault", "valuation", "voucher"],
  W: ["wealth", "windfall", "wages", "wholesale"],
  X: ["x-factor", "xerox", "xenon", "x-ray"],
  Y: ["yield", "yacht", "yen", "year-end"],
  Z: ["zillion", "zero-sum", "zoning", "zeal"],
};

export const LETTERS = Object.keys(CHAIN_WORDS);
