import { useEffect, useState } from 'react'
import { copyText } from './lib/copy'
import { decodeToken } from './lib/share'
import type { SharePayload } from './lib/shareBrief'

const NON_LATIN = /[^\u0000-\u00FF\u2018-\u201D\u2013\u2014\u2022\u2026]/
const num = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : 0)

export function SharedBrief({ token }: { token: string }) {
  const [state, setState] = useState<'loading' | 'bad' | SharePayload>('loading')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let alive = true
    decodeToken<SharePayload>(token).then((d) => {
      if (!alive) return
      if (d && d.v === 1 && typeof d.brief === 'string' && d.brief.trim()) {
        setState({
          v: 1,
          title: String(d.title ?? 'Project brief').slice(0, 80),
          brief: d.brief,
          counts: { confirmed: num(d.counts?.confirmed), unclear: num(d.counts?.unclear), missing: num(d.counts?.missing) },
        })
      } else setState('bad')
    })
    return () => { alive = false }
  }, [token])

  const data = typeof state === 'object' ? state : null

  async function exportAs(kind: 'docx' | 'pdf') {
    if (!data || busy) return
    setBusy(kind); setMsg('')
    try {
      const m = await import('./lib/exports')
      const blob = kind === 'docx' ? await m.makeDocx(data.brief) : await m.makePdf(data.brief)
      m.downloadBlob(blob, `${m.fileSafe(data.title)}.${kind}`)
    } catch {
      setMsg('Export failed. Use Copy brief instead.')
    } finally { setBusy('') }
  }

  const card = 'mx-auto max-w-3xl rounded-[24px] bg-white p-6 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]'

  if (state === 'loading') {
    return <main className="min-h-screen px-5 py-12"><p role="status" className={card}>Opening the brief...</p></main>
  }
  if (!data) {
    return (
      <main className="min-h-screen px-5 py-12">
        <div className={card}>
          <h1 className="serif text-[28px]">This link can't be opened</h1>
          <p className="mt-3 text-sm opacity-80">The link looks cut off or damaged. Ask the person who sent it to share it again.</p>
          <a className="pill pill-sm pill-fill mt-5 inline-block" href="#/">Make your own brief</a>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen px-5 py-12">
      <div className={card}>
        <p className="text-xs font-semibold uppercase tracking-widest opacity-70">BriefReady - read-only brief</p>
        <h1 className="serif mt-2 text-[30px] leading-tight">{data.title}</h1>
        <p className="mt-3 text-sm">
          {data.counts.confirmed} confirmed, {data.counts.unclear} unclear, {data.counts.missing} missing
        </p>
        <p className="mt-1 text-xs opacity-70">This link contains the brief itself. Anyone with the link can read it, and it cannot be revoked.</p>
        <div className="mt-5 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-2xl border border-ink/15 bg-cream2 p-4 font-mono text-xs leading-relaxed">
          {data.brief}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="pill pill-sm" onClick={async () => { await copyText(data.brief); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>
            {copied ? 'Copied' : 'Copy brief'}
          </button>
          <button className="pill pill-sm" disabled={!!busy} onClick={() => exportAs('docx')}>{busy === 'docx' ? 'Preparing...' : 'Download .docx'}</button>
          <button className="pill pill-sm" disabled={!!busy} onClick={() => exportAs('pdf')}>{busy === 'pdf' ? 'Preparing...' : 'Download .pdf'}</button>
          <a className="pill pill-sm pill-fill" href="#/">Make your own brief</a>
        </div>
        {msg && <p role="alert" className="mt-3 text-sm text-[#8e2a2c]">{msg}</p>}
        {NON_LATIN.test(data.brief) && <p className="mt-2 text-xs opacity-70">The PDF cannot draw non-English letters (they show as ?). Use .docx for those.</p>}
      </div>
    </main>
  )
}
