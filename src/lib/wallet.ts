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
/**
 * Every chain whose shape the string fits. Used to refuse a guess: an address
 * that fits two shapes is reported as ambiguous rather than filed under whichever
 * pattern happened to run first.
 */
export function chainsMatching(value: string): WalletChain[] {
  const text = value.trim();
  const chains: WalletChain[] = [];
  for (const { chain, pattern } of WALLET_PATTERNS) {
    const single = new RegExp(`^(?:${pattern.source})$`);
    if (!single.test(text)) continue;
    if (chain === "solana" && /[0OIl]/.test(text)) continue;
    if (!chains.includes(chain)) chains.push(chain);
  }
  return chains;
}

// Characters that mean the string is part of a path, a query or an identifier
// rather than an address standing on its own.
const ADDRESS_NEIGHBOURS = new Set(["/", "=", "?", "&", ".", "-", "_", "%", "@", ":", "+"]);

/**
 * Whether a shape that matched is plausibly an address and not a word.
 *
 * The loose patterns (Solana's and XRP's) match any 32 to 44 base58 characters,
 * which is most of the identifiers in a modern page: a React symbol, a build
 * hash, a long number in a path. A real address carries digits and letters, is
 * never a run of digits alone, and stands on its own instead of sitting inside
 * a URL or an identifier.
 */
function looksLikeAddress(text: string, address: string, index: number): boolean {
  if (/^\d+$/.test(address)) return false;
  if (!/[0-9]/.test(address) || !/[a-z]/i.test(address)) return false;
  if ((address.match(/[0-9]/g) ?? []).length < 2) return false;
  const before = index > 0 ? text[index - 1] : "";
  const after = index + address.length < text.length ? text[index + address.length] : "";
  if (ADDRESS_NEIGHBOURS.has(before) || ADDRESS_NEIGHBOURS.has(after)) return false;
  return true;
}

export function detectWalletAddresses(text: string): WalletHit[] {
  const found: WalletHit[] = [];
  const seen = new Set<string>();
  for (const { chain, pattern } of WALLET_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const address = match[0];
      if (seen.has(address)) continue;
      // A Solana-shaped string with characters base58 never uses is not one.
      if (chain === "solana" && /[0OIl]/.test(address)) continue;
      if (!looksLikeAddress(text, address, match.index ?? 0)) continue;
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

export function detectWalletDemand(text: string): string | null {
  const lowered = text.toLowerCase();
  if (/connect (your )?wallet|wallet connect|link your wallet/.test(lowered)) return "connect wallet";
  // The gap allows a decimal point: "send 0.5 ETH" is the shape, and a pattern
  // that stops at the first full stop misses it.
  if (/(send|transfer|top ?up|fund)\b[\s\S]{0,60}?\b(wallet|address|btc|eth|usdt|usdc|tron|crypto)\b/.test(lowered)) {
    return "deposit request";
  }
  // "Deposit address: 0x…" is how an exchange labels an address, so the label
  // alone is not a demand; a deposit asked to go somewhere is.
  if (/\bdeposit\b(?!\s+(address|wallet))[\s\S]{0,60}?\b(to|into)\b[\s\S]{0,40}?\b(wallet|address|account)\b/.test(lowered)) {
    return "deposit request";
  }
  if (/guaranteed (profit|return|returns|income)|risk[- ]free (profit|return)|\b\d{1,3}% (daily|weekly|monthly) (return|profit)/.test(lowered)) {
    return "promised return";
  }
  if (/(only|last) \d+ (spots?|places?|hours?|slots?) (left|remaining)|offer ends in|countdown/.test(lowered)) {
    return "countdown";
  }
  return null;
}
