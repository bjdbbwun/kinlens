// ---------------------------------------------------------------------------
// Reading a shared payload.
//
// Android hands a share target a query string: title, text and url, any of
// which can be empty, and the text can be a bare link, a link inside a
// paragraph, or a message with no link at all. This file turns that into the
// one thing the checker needs, and says plainly when there is nothing to check.
// ---------------------------------------------------------------------------

export interface SharePayload {
  title: string;
  text: string;
  url: string;
}

export const PENDING_SHARE_KEY = 'sussbury:pending-share';

/** True for the path the manifest declares as the share target. */
export function isSharePath(pathname: string): boolean {
  const path = (pathname || '/').replace(/\/+$/, '');
  return path === '/share';
}

/** The payload in a query string, or null when there is nothing in it. */
export function readSharePayload(search: string): SharePayload | null {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  } catch {
    return null;
  }
  const payload: SharePayload = {
    title: (params.get('title') ?? '').trim(),
    text: (params.get('text') ?? '').trim(),
    url: (params.get('url') ?? '').trim(),
  };
  if (!payload.title && !payload.text && !payload.url) return null;
  return payload;
}

/**
 * The first web address in the payload, or null. A bare link, a link inside a
 * sentence and a link in the separate url parameter all land here; a message
 * with no link does not.
 */
export function extractUrl(payload: SharePayload | null): string | null {
  if (!payload) return null;
  const candidates = [payload.url, payload.text, payload.title];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const direct = candidate.trim();
    if (/^https?:\/\/[^\s]+$/i.test(direct)) return stripTrailingPunctuation(direct);
    const found = candidate.match(/https?:\/\/[^\s<>"')]+/i);
    if (found) return stripTrailingPunctuation(found[0]);
  }
  return null;
}

function stripTrailingPunctuation(value: string): string {
  return value.replace(/[.,;:!?)\]]+$/, '');
}

/**
 * iOS Safari has no share target: an app cannot register to receive shares from
 * another app. Saying that plainly beats a screen that looks broken.
 */
export function shareTargetUnsupported(userAgent: string): boolean {
  const ua = userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile/.test(ua));
  return isIos;
}
