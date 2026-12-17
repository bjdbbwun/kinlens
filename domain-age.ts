// Registration age when RDAP has nothing to say.
//
// .ma is the case that matters here: IANA registers no RDAP service for it, so
// every Moroccan domain came back DOMAIN_AGE_UNKNOWN. The registry does run a
// WHOIS service on port 43, and it answers with a real "Creation Date".
//
// Certificate transparency was tried first and rejected: crt.sh answered for
// two of four .ma domains, took up to thirty seconds on the one with 237
// certificates, then returned empty responses for the next five. A first
// certificate is also not a registration date, so it would have been a proxy
// presented as a fact.

import { connect } from "node:net";

/** WHOIS servers for registries that publish no RDAP service. */
const WHOIS_SERVERS: Record<string, string> = {
  ma: "whois.registre.ma",
};

const WHOIS_TIMEOUT_MS = 6000;
const EARLIEST_PLAUSIBLE = Date.parse("1990-01-01T00:00:00Z");

/**
 * Pulls the registration date out of a WHOIS response. Registries disagree on
 * the label, so the common spellings are all accepted, and a line that does not
 * parse as a plausible date is ignored rather than guessed at.
 */
export function parseWhoisCreationDate(text: string): string | null {
  if (!text) return null;
  const patterns = [
    /^\s*creation date\s*:\s*(\S+)/im,
    /^\s*created(?: on)?\s*:\s*(\S+)/im,
    /^\s*registered(?: on)?\s*:\s*(\S+)/im,
    /^\s*domain registration date\s*:\s*(\S+)/im,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    const parsed = new Date(match[1]);
    if (Number.isNaN(parsed.getTime())) continue;
    if (parsed.getTime() < EARLIEST_PLAUSIBLE) continue;
    if (parsed.getTime() > Date.now()) continue;
    return parsed.toISOString();
  }
  return null;
}

/** Raw WHOIS text for a domain, or null when the registry does not answer. */
export function whoisQuery(domain: string, timeoutMs = WHOIS_TIMEOUT_MS): Promise<string | null> {
  const tld = domain.split(".").pop()?.toLowerCase() ?? "";
  const server = WHOIS_SERVERS[tld];
  if (!server) return Promise.resolve(null);

  return new Promise((resolve) => {
    let data = "";
    let settled = false;
    const socket = connect({ host: server, port: 43 });
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(`${domain}\r\n`));
    socket.on("data", (chunk: string) => {
      data += chunk;
    });
    socket.on("end", () => finish(data || null));
    socket.on("close", () => finish(data || null));
    socket.on("error", () => finish(null));
  });
}

/** Registration date from WHOIS, when the registry for that TLD has a server here. */
export async function whoisCreationDate(domain: string, timeoutMs = WHOIS_TIMEOUT_MS): Promise<string | null> {
  const text = await whoisQuery(domain, timeoutMs);
  return text ? parseWhoisCreationDate(text) : null;
}
