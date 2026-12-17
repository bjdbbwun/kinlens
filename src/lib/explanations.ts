// ---------------------------------------------------------------------------
// One entry point for the explanation a result carries.
//
// Today it renders templates. The model hook is deliberately a fallback in the
// other direction: a model is only asked when one is configured, and anything
// it returns that is not a short list of strings is thrown away in favour of
// the templates. A scan explanation must never be the place a fact appears
// that the scanner did not measure.
// ---------------------------------------------------------------------------

import { explainInArabic, type ArabicSignal } from './arabic-explanations';
import { renderReasons, type ScanSignal } from './reasons';

export type ExplainVerdict = 'safe' | 'suspicious' | 'dangerous' | 'unknown';

export interface ExplainInput {
  verdict: ExplainVerdict;
  signals: ScanSignal[] | undefined;
  /** App language name, e.g. "Darija", "Arabic", "French". */
  language: string;
  /** Optional fetcher, so the model path can be tested without a network. */
  fetchImpl?: typeof fetch;
  /** Optional endpoint; when absent, templates are used. */
  modelEndpoint?: string;
}

export interface ExplainResult {
  lines: string[];
  /** Where the text came from: "template" or "model". */
  source: 'template' | 'model';
}

// Arabic carries the three-line explanation layer (lib/arabic-explanations.ts).
const ARABIC_LANGUAGES = new Set(['arabic', 'ar', 'ar-ma']);

export function isArabic(language: string): boolean {
  return ARABIC_LANGUAGES.has(String(language ?? '').trim().toLowerCase());
}

function templateLines(input: ExplainInput): string[] {
  if (isArabic(input.language)) {
    return explainInArabic(input.verdict, (input.signals ?? []) as ArabicSignal[]);
  }
  if (input.verdict === 'unknown') {
    const signals = input.signals && input.signals.length > 0
      ? input.signals
      : [{ code: 'PAGE_UNREACHABLE', severity: 'info' as const }];
    return renderReasons(signals, input.language);
  }
  const supporting = (input.signals ?? []).filter((signal) => signal.severity !== 'info');
  if (supporting.length > 0) return renderReasons(supporting, input.language);
  return renderReasons([{ code: 'NO_SIGNALS', severity: 'info' }], input.language);
}

/** A model's answer is only accepted when it is one to three short strings. */
function acceptModelLines(value: unknown): string[] | null {
  const lines = (value as { lines?: unknown })?.lines;
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 3) return null;
  if (!lines.every((line) => typeof line === 'string' && line.trim().length > 0 && line.length <= 400)) return null;
  return lines.map((line) => (line as string).trim());
}

export async function explainScan(input: ExplainInput): Promise<ExplainResult> {
  const fallback = templateLines(input);
  const endpoint = input.modelEndpoint;
  if (!endpoint) return { lines: fallback, source: 'template' };

  try {
    const doFetch = input.fetchImpl ?? fetch;
    const response = await doFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verdict: input.verdict,
        signals: (input.signals ?? []).map((signal) => ({ code: signal.code, severity: signal.severity, params: signal.params })),
        language: input.language,
      }),
    });
    if (!response.ok) return { lines: fallback, source: 'template' };
    const lines = acceptModelLines(await response.json());
    if (!lines) return { lines: fallback, source: 'template' };
    return { lines, source: 'model' };
  } catch {
    // A model that is down, slow or answers with something unusable leaves the
    // result exactly as the templates would have it.
    return { lines: fallback, source: 'template' };
  }
}

/** The template text, without any chance of a model call. */
export function explainScanWithTemplates(input: ExplainInput): ExplainResult {
  return { lines: templateLines(input), source: 'template' };
}
