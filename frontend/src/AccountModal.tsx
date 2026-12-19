import { useEffect } from 'react'

export function AccountModal({ email, userId, count, status, onClose, onSignOut }: {
  email: string; userId: string; count: number; status: string; onClose: () => void; onSignOut: () => void
}) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onClose])

  const ok = !status
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="acct-h" className="w-full max-w-sm rounded-[24px] bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#8e2a2c] text-lg font-semibold text-white" aria-hidden="true">
            {email.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 id="acct-h" className="serif text-[22px] leading-tight">My account</h2>
            <p className="truncate text-sm opacity-80">{email}</p>
          </div>
        </div>
        <dl className="mt-5 space-y-2 rounded-xl bg-cream2 p-3 text-sm">
          <div className="flex justify-between gap-3"><dt className="opacity-70">Status</dt><dd className="font-semibold">Signed in</dd></div>
          <div className="flex justify-between gap-3"><dt className="opacity-70">Cloud sync</dt><dd className="font-semibold">{ok ? 'On, up to date' : 'Problem'}</dd></div>
          <div className="flex justify-between gap-3"><dt className="opacity-70">Saved briefs</dt><dd className="font-semibold">{count}</dd></div>
          <div className="flex justify-between gap-3"><dt className="opacity-70">Account ID</dt><dd className="font-mono text-xs">{userId.slice(0, 8)}...</dd></div>
        </dl>
        {!ok && <p role="alert" className="mt-3 text-sm text-[#8e2a2c]">{status}</p>}
        <p className="mt-3 text-xs opacity-70">Your briefs sync to this account and only you can read them. When you sign out, this browser's copy is removed. Your briefs stay safe in your account.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className="pill pill-sm pill-fill" onClick={onSignOut}>Sign out</button>
          <button type="button" className="pill pill-sm" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
