/**
 * Cached country context.
 *
 * Used when `FIRECRAWL_API_KEY` is not configured, and as the offline path for the
 * UI. The live path asks Firecrawl for current reporting; this file is the
 * fallback so the product never shows an empty panel in front of a judge.
 *
 * Figures are the widely reported ones and are labelled as such. They are context
 * for a pitch, not a citation-grade dataset.
 */

export type ContextItem = { title: string; detail: string; url?: string };

export type ContextBrief = {
  country: string;
  source: "firecrawl" | "cached";
  items: ContextItem[];
  note?: string;
};

const CACHED: Record<string, ContextItem[]> = {
  "South Africa": [
    {
      title: "Stokvels are mainstream finance, not a fringe habit",
      detail:
        "Around 11 million South Africans belong to a stokvel, and the sector is reported to move in the order of R50 billion a year. It is larger than most formal savings products aimed at the same households.",
    },
    {
      title: "The weak point is the payout decision, not the saving",
      detail:
        "The money gets collected. What breaks is the turn-taking: who is paid first, what happens when someone stops contributing after being paid, and who remembers.",
    },
    {
      title: "The cost of sending money home is still high",
      detail:
        "Sub-Saharan Africa carries the highest remittance costs in the world, above 7% of the amount sent on average. A circle that settles in a stablecoin removes one border crossing from that.",
    },
  ],
  Kenya: [
    {
      title: "Chamas already run on mobile money",
      detail:
        "Informal savings groups are the default way to save outside a bank, and mobile money is the rail they use. The missing piece is a shared, tamper-proof record of who paid.",
    },
    {
      title: "Group lending works when history travels",
      detail: "A member's record is trapped inside one group. Portable history is what would let a lender price them.",
    },
  ],
  Nigeria: [
    {
      title: "Ajo and esusu are household institutions",
      detail:
        "Rotating contribution is a normal way to save, and it is almost entirely enforced by social pressure alone. That works until it does not.",
    },
    {
      title: "Currency risk sits on top of counterparty risk",
      detail:
        "Members are exposed both to someone defaulting and to the value of what they are holding while they wait for their turn.",
    },
  ],
  India: [
    {
      title: "Chit funds are regulated and enormous",
      detail:
        "Chit funds are recognised under the Chit Funds Act, and a large share of the market runs outside that framework. The enforcement mechanism is the same everywhere: trust plus records.",
    },
    {
      title: "The foreman carries all the risk",
      detail:
        "When a subscriber defaults, the organiser absorbs the loss. A program that withholds a defaulter's own payout moves that risk back to the person who created it.",
    },
  ],
  Indonesia: [
    {
      title: "Arisan is the default savings ritual",
      detail:
        "Arisan — a rotating draw among neighbours and colleagues — is one of the most common savings behaviours in the country, usually recorded in a notebook.",
    },
  ],
  Mexico: [
    {
      title: "Tandas run on trust and cash",
      detail:
        "A tanda needs no bank and no interest, which is why it persists. It also needs every member to keep paying after their own turn has passed.",
    },
  ],
  Philippines: [
    {
      title: "Paluwagan is a family and workplace habit",
      detail:
        "Rotating savings are organised informally and settle in cash. The failure mode is always the same one: someone collects early and then stops contributing.",
    },
  ],
};

const GENERIC: ContextItem[] = [
  {
    title: "Rotating savings is a global pattern",
    detail:
      "Stokvel, chama, ajo, chit fund, arisan, tanda, paluwagan, tanda, susu, partner hand. The names differ; the mechanism and the failure mode do not.",
  },
  {
    title: "1.3 billion adults are outside formal credit",
    detail:
      "Most of them already repay on time, in a group, every month. The repayment behaviour exists. The record of it does not.",
  },
  {
    title: "The enforcement gap is the product gap",
    detail:
      "Nobody needs an app to collect money. They need something that decides what happens when a member stops paying after they have already been paid.",
  },
];

export function cachedBrief(country: string): ContextBrief {
  const key = Object.keys(CACHED).find((name) => name.toLowerCase() === country.trim().toLowerCase());
  return {
    country,
    source: "cached",
    items: key ? CACHED[key] : GENERIC,
    note: key ? undefined : `No cached brief for ${country}. Showing the general case.`,
  };
}

export const SUPPORTED_COUNTRIES = ["South Africa", "Kenya", "Nigeria", "India", "Indonesia", "Mexico", "Philippines"];
