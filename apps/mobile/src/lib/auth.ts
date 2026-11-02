import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { env } from "./env";
import { uuid } from "./crypto";

const AUTH = `${env.convexSiteUrl}/api/auth`;
const SESSION_KEY = "notes-session";
const REDIRECT = "notes://auth";

/**
 * Signs in the way the desktop app does: the web app (signed in with Google)
 * approves this phone on /connect/desktop and hands back a one-time token on
 * the `notes://` scheme, exchanged here for a session of the app's own.
 */
export async function signIn(): Promise<{ ok: true } | { ok: false; error: string }> {
  const state = uuid().replaceAll("-", "");
  const result = await WebBrowser.openAuthSessionAsync(`${env.webUrl}/connect/desktop?app=mobile&state=${state}`, REDIRECT);
  if (result.type !== "success") return { ok: false, error: "Sign-in was cancelled." };
  const params = new URL(result.url).searchParams;
  const token = params.get("token");
  if (params.get("state") !== state || !token) return { ok: false, error: "That sign-in link didn’t match. Try again." };
  const response = await fetch(`${AUTH}/one-time-token/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  if (!response.ok) return { ok: false, error: "The sign-in code expired. Try again." };
  const body = (await response.json()) as { session?: { token?: string } };
  const session = response.headers.get("set-auth-token") ?? body.session?.token;
  if (!session) return { ok: false, error: "No session came back. Try again." };
  await SecureStore.setItemAsync(SESSION_KEY, session);
  cachedJwt = null;
  return { ok: true };
}

export const loadSession = () => SecureStore.getItemAsync(SESSION_KEY);

let cachedJwt: { token: string; expires: number } | null = null;

/** A Convex JWT for the stored session; null once the session has ended. */
export async function convexToken(forceRefresh: boolean): Promise<string | null> {
  if (!forceRefresh && cachedJwt && cachedJwt.expires > Date.now() + 60_000) return cachedJwt.token;
  const session = await loadSession();
  if (!session) return null;
  try {
    const response = await fetch(`${AUTH}/convex/token`, { headers: { Authorization: `Bearer ${session}` } });
    if (response.status === 401) {
      await SecureStore.deleteItemAsync(SESSION_KEY);
      cachedJwt = null;
      return null;
    }
    if (!response.ok) return usableCached(forceRefresh);
    const { token } = (await response.json()) as { token: string };
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { exp?: number };
    cachedJwt = { token, expires: (payload.exp ?? 0) * 1000 };
    return token;
  } catch {
    return usableCached(forceRefresh);
  }
}

const usableCached = (forceRefresh: boolean) =>
  !forceRefresh && cachedJwt && cachedJwt.expires > Date.now() ? cachedJwt.token : null;

export async function signOut() {
  const session = await loadSession();
  if (session)
    await fetch(`${AUTH}/sign-out`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session}`, "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => {});
  await SecureStore.deleteItemAsync(SESSION_KEY);
  cachedJwt = null;
}
