import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { ClarifyPage } from './ClarifyPage'
import { SharedBrief } from './SharedBrief'
import { ErrorBoundary } from './ErrorBoundary'

function Root() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const f = () => setHash(window.location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const m = hash.match(/^#\/clarify\/(.+)$/)
  if (m) return <ClarifyPage key={m[1]} token={m[1]} />
  const sh = hash.match(/^#\/share\/(.+)$/)
  if (sh) return <SharedBrief key={sh[1]} token={sh[1]} />
  return <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>,
)