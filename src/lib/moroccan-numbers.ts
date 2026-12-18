// ---------------------------------------------------------------------------
// What kind of number is in the message.
//
// The plan is the ANRT's, the Moroccan telecom regulator: "Plan national de
// numérotation", version of 07.11.2025, read 2026-12-18:
//   https://anrt.ma/sites/default/files/2025-11/Blocs%20de%20num%C3%A9ros%20par%20op%C3%A9rateur%20-%20Site%20Web%20-%20Ver.%20Fr%20-07.11.2025%20-.pdf
//   - mobile:           0ZABPQMCDU with Z = 6 or 7
//   - geographic (fixed): 0ZABPQMCDU with Z = 5
//   - non-geographic:   0ZABPQMCDU with Z = 8
// The 07 mobile prefix was added by the ANRT in July 2016:
//   https://anrt.ma/a-propos/communiques/plan-national-de-numeration-un-prefixe-07-supplementaire-pour-la-telephonie
//
// Short codes are three to five digits dialled as they are, with no prefix. The
// ANRT publishes operator blocks, not a list of the service codes, so a short
// code is recognised by its shape and by the words around it, never by its
// length alone: "4500 درهم" is a price, not a number to call.
//
// This file answers one question only: what kind of number is this. It never
// says whose number it is. Identity comes from the registry in
// official-senders.ts, and even there it is a published channel, not proof of
// who sent a message.
// ---------------------------------------------------------------------------

export type MoroccanNumberKind = 'mobile' | 'fixed' | 'non-geographic' | 'short' | 'unknown';

export interface MoroccanNumber {
  /** The number as it was written, separators and all. */
  raw: string;
  /** The number as dialled, separators removed: "0522060000", "+212522060000", "4747". */
  digits: string;
  /** The national form with its leading zero, when it is a full Moroccan number. */
  national: string | null;
  /** The E.164 form, when it is a full Moroccan number. */
  e164: string | null;
  kind: MoroccanNumberKind;
  /**
   * A word that asks the reader to call sits just before the number. A short
   * code without one is only worth reporting when the registry knows it.
   */
  called: boolean;
}

// A full Moroccan number, written the way people write them: with spaces, dots
// or dashes between the groups, or with nothing between them at all.
const INTERNATIONAL = /(?:\+|00)\s?212(?:[\s.-]?\d){9}/g;
const NATIONAL = /(?<!\d)0[5-8](?:[\s.-]?\d){8}(?!\d)/g;
const SHORT = /(?<![\d+])\d{3,5}(?![\d])/g;

// The words that turn a bare number into a number to call. Deliberately the
// verbs and the nouns, not every preposition: "على" appears in half the
// sentences in Darija and would make every four-digit number a phone number.
const CALL_CUE = /(اتصل|اتصلوا|عيّط|عيط|كلم|هاتف|رقم|appel|appelez|contactez|contact|composez|call|phone|tél|tel|numéro|numero)/i;

// A number right after a code word is a code, not a number to call.
const CODE_BEFORE = /(رمز|كود|code|pin)\s*[:：]?\s*$/i;

// A short code followed by a unit is a quantity. "121 درهم" is a price, and the
// fact that 121 is also Orange's number does not make it one here.
const UNIT_AFTER = /^\s*(درهم|دراهم|دهم|dh|dhs|mad|%|كلم|كم|km|جرام|غرام|دقيقة|ثانية)/i;

/** True when a number is written as part of a link or an address, not as one to call. */
function stripAddresses(text: string): string {
  return text
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ')
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:ma|com|net|org|info|xyz|top|shop|site|online|app|link|ly|io|co|me)\b\S*/gi, ' ');
}

/** The kind of a full national number, read from the digit after the zero. */
export function kindOfNational(national: string): MoroccanNumberKind {
  const lead = national.charAt(1);
  if (lead === '5') return 'fixed';
  if (lead === '6' || lead === '7') return 'mobile';
  if (lead === '8') return 'non-geographic';
  return 'unknown';
}

/**
 * Every number in the text, in the order it appears. A full number is always
 * returned; a short code is returned with `called` set so the caller can decide
 * whether the sentence around it makes it a number to call.
 */
export function parseMoroccanNumbers(text: string): MoroccanNumber[] {
  if (!text) return [];
  const body = stripAddresses(text);
  const numbers: MoroccanNumber[] = [];
  const taken: Array<[number, number]> = [];
  const overlaps = (start: number, end: number) =>
    taken.some(([from, to]) => start < to && end > from);

  for (const match of body.matchAll(INTERNATIONAL)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    taken.push([start, end]);
    const dialled = raw.replace(/\D/g, '').replace(/^00/, '');
    if (dialled.length !== 12 || !dialled.startsWith('212')) continue;
    const national = '0' + dialled.slice(3);
    numbers.push({
      raw: raw.trim(),
      digits: '+' + dialled,
      national,
      e164: '+' + dialled,
      kind: kindOfNational(national),
      called: true,
    });
  }

  for (const match of body.matchAll(NATIONAL)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    if (overlaps(start, end)) continue;
    taken.push([start, end]);
    const national = raw.replace(/\D/g, '');
    if (national.length !== 10) continue;
    numbers.push({
      raw: raw.trim(),
      digits: national,
      national,
      e164: '+212' + national.slice(1),
      kind: kindOfNational(national),
      called: true,
    });
  }

  for (const match of body.matchAll(SHORT)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    if (overlaps(start, end)) continue;
    if (UNIT_AFTER.test(body.slice(end, end + 12))) continue;
    if (CODE_BEFORE.test(body.slice(Math.max(0, start - 14), start))) continue;
    const before = body.slice(Math.max(0, start - 40), start);
    numbers.push({
      raw,
      digits: raw,
      national: null,
      e164: null,
      kind: 'short',
      called: CALL_CUE.test(before),
    });
  }

  // Reading order, so the sentence the reader meets first is the one we answer.
  return numbers.sort((a, b) => body.indexOf(a.raw) - body.indexOf(b.raw));
}
