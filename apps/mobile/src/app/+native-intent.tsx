/**
 * Android also opens the sign-in redirect (notes://auth?token=…) as a link
 * while the browser hands it to the sign-in screen; land on the home screen.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return /^(notes:\/\/|\/)auth\b/.test(path) ? "/" : path;
}
