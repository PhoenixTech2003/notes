import WorkspaceLayout from '@/app/(workspace)/layout'
import WorkspacePage from '@/app/(workspace)/[[...path]]/page'
import { useWorkspacePathname } from './navigation'
import { SignInPage } from './sign-in'

/** The web app's two routes: sign-in, and the workspace shell for every other path. */
export function App() {
  const pathname = useWorkspacePathname()
  if (pathname === '/sign-in') return <SignInPage />
  return (
    <WorkspaceLayout>
      <WorkspacePage />
    </WorkspaceLayout>
  )
}
