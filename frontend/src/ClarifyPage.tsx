import { useEffect, useMemo, useState } from 'react'
import { decodeToken } from './lib/share'
import { makeReplyCode, MAX_ANSWER, type ClarifyPayload } from './lib/clarify'
import { copyText } from './lib/copy'

/** What the CLIENT sees. No account and no server: the questions travel inside the link. */
export function ClarifyPage({ token }: { token: string }) {
  const [data, setData] = useState<ClarifyPayload | null | undefined>(undefined)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true
    decodeToken<ClarifyPayload>(token).then((d) => {
      if (!live) return
      const ok = d && d.v === 1 && typeof d.original === 'string' && typeof d.h === 'string' && Array.isArray(d.qs)
      setData(ok ? d : null)
    })
    return () => { live = false }
  }, [token])

  const answered = useMemo(() => Object.values(answers).filter((a) => a.trim()).length, [answers])

  async function finish() {
    setErr('')
    if (!data) return
    try {
      setCode(await makeReplyCode(data.original, answers))
    } catch {
      setErr('Could not create the reply. Please shorten your answers and try again.')
    }
  }

  const card = 'rounded-[24px] bg-white p-5 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]'

  return (
    <div className="min-h-screen px-5 py-10 lg:px-11">
      <div className="mx-auto max-w-[820px]">
        <p className="text-[22px] tracking-tight">BRIEFREADY</p>

        {data === undefined && <p role="status" className="mt-10 opacity-70">Opening your questions…</p>}

        {data === null && (
          <div role="alert" className={`${card} mt-10`}>
            <h1 className="text-[28px]">This link could not be opened</h1>
            <p className="mt-2 opacity-80">It may have been cut short when it was copied. Ask the person who sent it to share the link again.</p>
            <a className="pill pill-fill mt-5 inline-block" href={window.location.pathname}>Go to BriefReady</a>
          </div>
        )}

        {data && (
          <>
            <h1 className="mt-8 text-[clamp(30px,4.4vw,52px)] uppercase leading-[1.08]">A few quick questions</h1>
            <p className="mt-3 max-w-[560px] text-[17px] leading-[1.65] opacity-85">
              {data.title ? <>About “{data.title}”. </> : null}
              Answer what you can. Short answers are fine, and you can skip anything you are unsure about.
            </p>

            <blockquote className="mt-6 rounded-2xl bg-white/70 p-5 text-[16px] leading-[1.7]">
              <span className="block text-xs font-semibold uppercase tracking-[.14em] opacity-60">Your original message</span>
              <span className="mt-1 block whitespace-pre-wrap">{data.original}</span>
            </blockquote>

            {data.qs.length === 0 && <p className="mt-8 rounded-2xl bg-[#e6f1e7] p-4">Nothing is left to ask. Thank you!</p>}

            <ol className="mt-8 space-y-4">
              {data.qs.map((q, n) => (
                <li key={q.id} className={card}>
                  <label htmlFor={`q-${q.id}`} className="block">
                    <span className="text-xs font-semibold uppercase tracking-[.14em] opacity-60">Question {n + 1} of {data.qs.length}</span>
                    <span className="mt-1 block text-[18px] leading-snug">{q.q}</span>
                  </label>
                  <textarea
                    id={`q-${q.id}`}
                    maxLength={MAX_ANSWER}
                    rows={2}
                    value={answers[q.id] ?? ''}
                    onChange={(e) => { setAnswers({ ...answers, [q.id]: e.target.value }); setCode('') }}
                    placeholder="Your answer"
                    className="mt-3 w-full resize-none rounded-2xl border border-ink/15 bg-cream2 p-3 text-[16px] outline-none focus:border-[#8e2a2c]"
                  />
                </li>
              ))}
            </ol>

            {data.qs.length > 0 && (
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button className="pill pill-fill" disabled={answered === 0} onClick={finish}>Create my reply</button>
                <span className="text-sm opacity-70" aria-live="polite">{answered} of {data.qs.length} answered</span>
              </div>
            )}

            {err && <p role="alert" className="mt-4 rounded-xl bg-[#f6dedc] p-3 text-[#8e2a2c]">{err}</p>}

            {code && (
              <div className={`${card} mt-8`}>
                <h2 className="text-[22px]">Send this back</h2>
                <p className="mt-2 text-[15px] leading-[1.6] opacity-85">
                  Copy the code below and send it to the person who shared this link, in the same chat or email.
                </p>
                <textarea
                  readOnly
                  aria-label="Your reply code"
                  value={code}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-3 h-28 w-full resize-none break-all rounded-2xl border border-ink/15 bg-cream2 p-3 font-mono text-[12px]"
                />
                <button
                  className="pill pill-fill mt-3"
                  onClick={async () => { await copyText(code); setCopied(true); setTimeout(() => setCopied(false), 1800) }}
                >
                  {copied ? 'Copied' : 'Copy reply'}
                </button>
              </div>
            )}

            <p className="mt-10 text-xs opacity-60">Your answers stay on this page until you copy the reply. Nothing is sent to a server.</p>
          </>
        )}
      </div>
    </div>
  )
}