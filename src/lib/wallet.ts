// Wallet address shapes, kept where the browser can read them as well as the
// server: the check page has to recognise a pasted address before it can ask the
// engine about it.

export type WalletChain = "ethereum" | "bitcoin" | "tron" | "solana" | "xrp";

export interface WalletHit {
  chain: WalletChain;
  address: string;
}

// The address shapes, each anchored on a word boundary so a fragment of a
// longer string never counts. Solana's is the loose one, so it is only accepted
// when the string is base58 throughout and nothing stricter has claimed it.
const WALLET_PATTERNS: { chain: WalletChain; pattern: RegExp }[] = [
  { chain: "ethereum", pattern: /\b0x[a-fA-F0-9]{40}\b/g },
  { chain: "bitcoin", pattern: /\bbc1[a-z0-9]{25,62}\b/g },
  { chain: "bitcoin", pattern: /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/g },
  { chain: "tron", pattern: /\bT[1-9A-HJ-NP-Za-km-z]{33}\b/g },
  { chain: "xrp", pattern: /\br[1-9A-HJ-NP-Za-km-z]{24,33}\b/g },
  { chain: "solana", pattern: /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g },
];

/**
 * Every wallet address in a piece of text, with the chain its shape belongs to.
 *
 * An address is not evidence on its own: every exchange, every block explorer
 * and every legitimate project page carries them. This only says what is there;
 * what it means is decided next to the behaviour around it.
 */
export function detectWalletAddresses(text: string): WalletHit[] {
  const found: WalletHit[] = [];
  const seen = new Set<string>();
  for (const { chain, pattern } of WALLET_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const address = match[0];
      if (seen.has(address)) continue;
      // A Solana-shaped string with characters base58 never uses is not one.
      if (chain === "solana" && /[0OIl]/.test(address)) continue;
      seen.add(address);
      found.push({ chain, address });
    }
  }
  return found;
}

/** The first wallet address in the text, or null. Used by the input path. */
export function firstWalletAddress(text: string): WalletHit | null {
  return detectWalletAddresses(text)[0] ?? null;
}
