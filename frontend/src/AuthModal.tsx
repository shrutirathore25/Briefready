import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { signIn, signUp } from './lib/cloud'

const DEMO_EMAIL = import.meta.env.VITE_DEMO_EMAIL as string | undefined
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD as string | undefined

function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message.toLowerCase() : ''
  if (m.includes('invalid login')) return 'Wrong email or password.'
  if (m.includes('already registered')) return 'This email already has an account. Use Sign in.'
  if (m.includes('password')) return 'Use a password with at least 6 characters.'
  if (m.includes('fetch') || m.includes('network')) return 'Cannot reach the sign-in service. You can keep using BriefReady as a guest.'
  return 'Could not sign in. Please try again.'
}

export function AuthModal({ onClose, onDone }: { onClose: () => void; onDone: (s: Session) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onClose])

  async function go(kind: 'in' | 'up') {
    if (busy) return
    if (!email.includes('@') || password.length < 6) { setMsg('Enter a valid email and a password of 6+ characters.'); return }
    setBusy(true); setMsg('')
    try {
      const s = kind === 'in' ? await signIn(email.trim(), password) : await signUp(email.trim(), password)
      if (s) onDone(s)
      else setMsg('Account created. Click Sign in to continue.')
    } catch (e) { setMsg(friendly(e)) }
    finally { setBusy(false) }
  }

  const field = 'mt-1 w-full rounded-xl border border-ink/15 bg-cream2 px-3 py-2 text-sm'
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="auth-h" className="w-full max-w-sm rounded-[24px] bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="auth-h" className="serif text-[24px]">Sign in (optional)</h2>
        <p className="mt-1 text-xs opacity-70">Guests are saved in this browser only. Signed-in briefs sync to your account and only you can read them.</p>
        <label htmlFor="a-email" className="mt-4 block text-sm font-semibold">Email</label>
        <input id="a-email" type="email" autoComplete="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="a-pw" className="mt-3 block text-sm font-semibold">Password</label>
        <input id="a-pw" type="password" autoComplete="current-password" className={field} value={password}
          onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go('in') }} />
        {msg && <p role="alert" className="mt-3 text-sm text-[#8e2a2c]">{msg}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="pill pill-sm pill-fill" disabled={busy} onClick={() => go('in')}>{busy ? 'Please wait...' : 'Sign in'}</button>
          <button className="pill pill-sm" disabled={busy} onClick={() => go('up')}>Sign up</button>
          <button className="pill pill-sm" onClick={onClose}>Cancel</button>
        </div>
        {DEMO_EMAIL && DEMO_PASSWORD && (
          <div className="mt-4 rounded-xl bg-cream2 p-3 text-xs">
            <b>Demo account for testing</b><br />Email: {DEMO_EMAIL}<br />Password: {DEMO_PASSWORD}
            <button className="pill pill-sm mt-2 block" onClick={() => { setEmail(DEMO_EMAIL); setPassword(DEMO_PASSWORD) }}>Fill demo login</button>
          </div>
        )}
      </div>
    </div>
  )
}
