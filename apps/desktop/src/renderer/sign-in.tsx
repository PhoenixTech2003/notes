import { useState } from 'react'
import { AppIcon } from '@/app/_components/app-icon'
import { ThemeToggle } from '@/app/_components/theme-toggle'
import { Button } from '@/components/ui/button'
import { loadSignIn } from '@/lib/search-params/sign-in'

export function SignInPage() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <main className="relative flex min-h-svh flex-1 items-center justify-center bg-background px-6 py-12">
      <ThemeToggle className="absolute top-6 right-6" />
      <div className="flex w-full max-w-sm flex-col items-start gap-6">
        <p className="flex items-center gap-2 text-[0.9375rem] font-semibold tracking-tight">
          <AppIcon />
          Notes
        </p>
        <h1 className="font-serif text-4xl leading-[1.1] font-medium tracking-tight text-balance">Somewhere to keep what you’re thinking.</h1>
        <p className="text-base leading-relaxed text-muted-foreground">Sign in with your browser. Notes opens the web app, where you approve this computer.</p>
        <Button
          size="lg"
          disabled={pending}
          onClick={async () => {
            setPending(true)
            setError(null)
            const result = await window.desktop.signIn()
            setPending(false)
            if (!result.ok) return setError(result.error)
            // Start fresh, as when opening the app signed in. Switching Convex auth
            // in place briefly reads as signed out and bounces back to this page.
            window.location.replace(loadSignIn(window.location.search).next ?? '/')
          }}
        >
          {pending ? 'Waiting for the browser…' : 'Sign in with the browser'}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </main>
  )
}
