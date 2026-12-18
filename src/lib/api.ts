import supabase from './supabase.js';

/**
 * Authorization header for this app's own API routes.
 *
 * The AI proxy and the enterprise endpoints now require a signed-in user, so
 * every call from the client carries the current Supabase access token. When
 * there is no session the header is simply absent and the server answers 401.
 */
export async function getAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data?.session?.access_token;

  return {
    'Content-Type': 'application/json',
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...extra,
  };
}
