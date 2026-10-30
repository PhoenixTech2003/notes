import './styles.css'
import { ConvexProviderWithAuth, ConvexReactClient } from 'convex/react'
import { NuqsAdapter, enableHistorySync } from 'nuqs/adapters/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { useDesktopAuth } from './auth'

// The pages move between URLs with history.pushState; let nuqs see it.
enableHistorySync()

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL, { unsavedChangesWarning: false })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConvexProviderWithAuth client={convex} useAuth={useDesktopAuth}>
      <NuqsAdapter>
        <App />
      </NuqsAdapter>
    </ConvexProviderWithAuth>
  </StrictMode>,
)
