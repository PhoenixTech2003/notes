/** What the renderer can ask of the main process. */
export type DesktopApi = {
  signIn(): Promise<{ ok: true } | { ok: false; error: string }>
  signOut(): Promise<void>
  /** A fresh Convex JWT for the stored session, or null when signed out. */
  convexToken(forceRefresh: boolean): Promise<string | null>
  hasSession(): Promise<boolean>
  openExternal(url: string): void
}
