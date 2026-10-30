import { convexToken } from './auth'

const CONVEX = import.meta.env.VITE_CONVEX_URL

/**
 * The storage URL of a note's image. The web app answers `/api/images/:id`
 * with a Next.js route that uses the session cookie; here the main process
 * asks Convex with the desktop session instead.
 */
export async function imageUrl(id: string) {
  const token = await convexToken(false)
  if (!token || !CONVEX) return null
  const response = await fetch(`${CONVEX}/api/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ path: 'note/queries:image', args: { id }, format: 'json' }),
  }).catch(() => null)
  if (!response?.ok) return null
  const body = (await response.json()) as { status: string; value?: string | null }
  return body.status === 'success' ? (body.value ?? null) : null
}
