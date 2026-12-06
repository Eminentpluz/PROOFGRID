export type PiNetwork = "Pi Network" | "Pi Testnet";

export function getPiNetworkForRequest(request: Request): PiNetwork {
  const hostname = new URL(request.url).hostname.toLowerCase();
  if (hostname === "proofgrid-mainnet.vercel.app") return "Pi Network";
  if (hostname === "proofgrid-virid.vercel.app") return "Pi Testnet";
  return process.env.NEXT_PUBLIC_PI_NETWORK === "testnet" ? "Pi Testnet" : "Pi Network";
}

export function getPiApiKeyForNetwork(network: PiNetwork) {
  if (network === "Pi Network") return process.env.PI_MAINNET_API_KEY?.trim();
  return process.env.PI_TESTNET_API_KEY?.trim() || process.env.PI_API_KEY?.trim();
}

export function hasPiApiKeyForNetwork(network: PiNetwork) {
  return Boolean(getPiApiKeyForNetwork(network));
}
