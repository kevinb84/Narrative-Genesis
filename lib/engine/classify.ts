import { THEME_KEYWORDS } from "@/lib/config";

export type ClassifiedLabel = {
  proposedLabel: string;
  classificationStatus: "hypothesis" | "unclassified";
  sharedMetadata: string[];
  contradictory: string[];
  metadataAgreement: number | null;
  description: string;
};

export function classifyCluster(
  members: Array<{
    symbol: string;
    name: string;
    categories: string[];
    description: string | null;
    honeypot: boolean | null;
  }>,
): ClassifiedLabel {
  const categoryCounts = new Map<string, number>();
  for (const member of members) {
    const unique = new Set(member.categories.map((category) => category.trim()).filter(Boolean));
    for (const category of unique) {
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    }
  }
  const ranked = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1]);
  const honeypots = members.filter((member) => member.honeypot === true).map((member) => member.symbol);
  const contradictory: string[] = [];
  if (honeypots.length > 0) {
    contradictory.push(`Honeypot flag present on ${honeypots.join(", ")}.`);
  }

  if (ranked.length > 0 && members.length > 0) {
    const [top, count] = ranked[0];
    const share = count / members.length;
    if (share >= 0.6 && count >= 2) {
      const others = ranked.slice(1, 4).map(([name, value]) => `${name} (${value})`);
      if (others.length > 0) {
        contradictory.push(`Other categories also appear: ${others.join(", ")}.`);
      }
      return {
        proposedLabel: top,
        classificationStatus: "hypothesis",
        sharedMetadata: [`${count} of ${members.length} members include the CoinGecko category “${top}”.`],
        contradictory,
        metadataAgreement: share,
        description: `Hypothesis only. The label comes from shared token categories returned by CoinGecko, not from a confirmed narrative.`,
      };
    }
  }

  const keywordCounts = new Map<string, number>();
  for (const member of members) {
    const haystack = `${member.name} ${member.symbol} ${member.description ?? ""}`.toLowerCase();
    for (const keyword of THEME_KEYWORDS) {
      const pattern = new RegExp(`\\b${keyword}\\b`, "i");
      if (pattern.test(haystack)) keywordCounts.set(keyword, (keywordCounts.get(keyword) ?? 0) + 1);
    }
  }
  const bestKeyword = [...keywordCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (bestKeyword && bestKeyword[1] >= Math.max(2, Math.ceil(members.length * 0.6))) {
    const share = bestKeyword[1] / members.length;
    return {
      proposedLabel: `Possible ${bestKeyword[0]} theme`,
      classificationStatus: "hypothesis",
      sharedMetadata: [
        `${bestKeyword[1]} of ${members.length} member names or descriptions mention “${bestKeyword[0]}”.`,
      ],
      contradictory,
      metadataAgreement: share,
      description:
        "Hypothesis only. The label is a keyword overlap in names or descriptions. It is not a verified sector classification.",
    };
  }

  if (ranked.length > 0) {
    contradictory.push("Category labels do not agree across a majority of members.");
  } else {
    contradictory.push("Token category metadata is missing or does not overlap.");
  }

  return {
    proposedLabel: "Unclassified Solana market cluster",
    classificationStatus: "unclassified",
    sharedMetadata: [],
    contradictory,
    metadataAgreement: ranked.length === 0 ? null : ranked[0][1] / members.length,
    description:
      "These assets moved together on measurable market features. Available metadata does not support a shared theme, so no narrative label was forced.",
  };
}
