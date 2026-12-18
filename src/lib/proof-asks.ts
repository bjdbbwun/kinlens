// The asks that are verdicts rather than signals, in one place.
//
// They are not a property of a page: a seed-phrase scam arrives by message, and a
// person who pastes it in must get the same answer as a person who pastes a link.
// Both paths run this, so a rule added here applies everywhere.

const SEED_PHRASE = /\b(enter|type|paste|provide|give|confirm|verify|submit|input)\b[\s\S]{0,60}?\b(seed|recovery|secret|mnemonic)\s+(phrase|words)\b|\b(enter|type|paste|provide|confirm)\b[\s\S]{0,40}?\b(12|24)[- ]word\s+(phrase|seed)\b/i;
const CARD_PIN = /\b(enter|confirm|verify|type)\b[^.!?]{0,40}\b(card\s+)?pin\b|\bpin\s+(code\s+)?(for|of)\s+your\s+card\b/i;
const GIFT_CARD_PAYMENT = /\b(gift\s?card|voucher)\s+(code|number)\b[^.!?]{0,40}\b(pay|payment|settle|clear|release)\b|\bpay\b[^.!?]{0,30}\bwith\s+(a\s+)?(gift\s?card|voucher)\b/i;
const REMOTE_INSTALL = /\b(install|download|run)\b[^.!?]{0,40}\b(anydesk|teamviewer|logmein|supremo|rustdesk|screenconnect|gotoassist)\b/i;
const CRYPTO_PAYMENT = /\b(pay|send|deposit|transfer)\b[\s\S]{0,40}?\b(bitcoin|btc|ethereum|eth|usdt|usdc|crypto|wallet)\b/i;

/**
 * The asks that are verdicts rather than signals: no legitimate service asks for
 * a seed phrase or a card PIN, or wants to be paid in a gift card code. Each one
 * requires the ask, not the bare word, so "forgot your PIN?" stays clean.
 */
export function detectProofAsk(text: string): { code: string; detail: string } | null {
  if (SEED_PHRASE.test(text)) return { code: "PROOF_SEED_PHRASE", detail: "seed phrase" };
  if (CARD_PIN.test(text)) return { code: "PROOF_CARD_PIN", detail: "card PIN" };
  if (GIFT_CARD_PAYMENT.test(text)) return { code: "PROOF_GIFT_CARD_PAYMENT", detail: "gift card payment" };
  if (REMOTE_INSTALL.test(text)) return { code: "PROOF_REMOTE_INSTALL", detail: "remote access install" };
  if (CRYPTO_PAYMENT.test(text) && /\b(0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,62})\b/.test(text)) {
    return { code: "PROOF_CRYPTO_PAYMENT", detail: "crypto payment" };
  }
  return null;
}
