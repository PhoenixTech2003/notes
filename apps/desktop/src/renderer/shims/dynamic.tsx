import { lazy, Suspense } from 'react'
import type { ComponentType, ReactNode } from 'react'

/** `next/dynamic` for the desktop app, on React.lazy. There's no server render to skip. */
export default function dynamic<P extends object>(load: () => Promise<ComponentType<P>>, options?: { ssr?: boolean; loading?: () => ReactNode }) {
  const Lazy = lazy(async () => ({ default: await load() }))
  return function Dynamic(props: P) {
    return (
      <Suspense fallback={options?.loading?.()}>
        <Lazy {...props} />
      </Suspense>
    )
  }
}
