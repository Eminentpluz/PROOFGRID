export const PROOF_CATEGORIES = [
  { value: "SMART_CONTRACTS", label: "Smart contracts & protocols", icon: "⌘", detail: "Deployments, upgrades, verified code and protocol state", count: "01" },
  { value: "DAPPS", label: "dApps & Web3 services", icon: "◈", detail: "Availability and functionality of decentralised apps", count: "02" },
  { value: "DEFI", label: "DeFi & liquidity", icon: "⇄", detail: "DEX pools, lending, staking and liquidity", count: "03" },
  { value: "TOKENS_NFTS", label: "Tokens & NFTs", icon: "◇", detail: "Token metadata, NFT authenticity and ownership claims", count: "04" },
  { value: "NETWORK_INFRASTRUCTURE", label: "Network infrastructure", icon: "⌁", detail: "Chain status, validators, RPCs and explorers", count: "05" },
  { value: "BRIDGES", label: "Bridges & interoperability", icon: "⤢", detail: "Cross-chain transfers and bridge operations", count: "06" },
  { value: "DAO_GOVERNANCE", label: "DAO & governance", icon: "◎", detail: "Proposals, votes and on-chain treasury actions", count: "07" },
  { value: "SECURITY_INCIDENTS", label: "Security & incidents", icon: "⌑", detail: "Exploit reports, suspicious activity and disclosures", count: "08" },
  { value: "EXCHANGES_MARKETS", label: "Exchanges & markets", icon: "▥", detail: "Listings, trading availability and market data", count: "09" },
  { value: "DEPIN_RWA", label: "DePIN & real-world assets", icon: "⌖", detail: "Decentralised physical networks and tokenised assets", count: "10" },
  { value: "AI_AGENTS", label: "AI agents & automation", icon: "✳", detail: "On-chain agents, autonomous execution and agent services", count: "11" },
  { value: "GAMING_METAVERSE", label: "Web3 gaming & metaverse", icon: "▣", detail: "Blockchain games, digital worlds and in-game assets", count: "12" },
] as const;

const LEGACY_CATEGORY_LABELS: Record<string, string> = {
  INFRASTRUCTURE: "Infrastructure",
  ESSENTIAL_SERVICES: "Essential services",
  LOCAL_COMMERCE: "Local commerce",
  PUBLIC_PROJECTS: "Public projects",
};

export function formatProofCategory(category: string) {
  const known = PROOF_CATEGORIES.find((item) => item.value === category);
  return known?.label ?? LEGACY_CATEGORY_LABELS[category] ?? category;
}
