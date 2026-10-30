/**
 * The desktop app's version of the web app's `@/state/navigation`, on plain
 * history.pushState, so the web pages run here without Next.js.
 */
import { useSyncExternalStore } from 'react'
import { clearLocalSession } from '@/state/session'
import { auth$ } from './auth'
import type { ComponentProps, MouseEvent } from 'react'

const NAVIGATE = 'workspace-navigate'

function go(method: 'pushState' | 'replaceState', href: string) {
  window.history[method](null, '', href)
  window.dispatchEvent(new Event(NAVIGATE))
}

export function useWorkspaceRouter() {
  return {
    push: (href: string) => go('pushState', href),
    replace: (href: string) => go('replaceState', href),
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(NAVIGATE, onChange)
  window.addEventListener('popstate', onChange)
  return () => {
    window.removeEventListener(NAVIGATE, onChange)
    window.removeEventListener('popstate', onChange)
  }
}

export function useWorkspacePathname() {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

export function WorkspaceLink({ href, onClick, prefetch, ...props }: ComponentProps<'a'> & { href: string; prefetch?: boolean }) {
  void prefetch
  return (
    <a
      {...props}
      href={href}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event)
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || props.target === '_blank') return
        if (href.startsWith('/') && !href.startsWith('//')) {
          event.preventDefault()
          go('pushState', href)
        }
      }}
    />
  )
}

export async function signOut() {
  await window.desktop.signOut()
  await clearLocalSession()
  auth$.signedIn.set(false)
  window.location.replace('/sign-in')
}
