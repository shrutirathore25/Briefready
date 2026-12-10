import { useEffect, useRef, useState } from 'react'

const API: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

type Status = 'confirmed' | 'unclear' | 'missing'
interface Item {
  id: string; status: Status; label: string; evidence?: string | null
  span?: { start: number; end: number } | null; why?: string | null
  question?: string | null; priority: string
}
interface Check { text: string; done: boolean; tbc: boolean }
interface Question { priority: string; text: string }
interface Result {
  original: string; project_type: string; mode: 'ai' | 'fallback'; notes: string[]
  items: Item[]; brief_markdown: string; checklist: Check[]; questions: Question[]
}

const EXAMPLES = [
  'Build a modern website for my business. It should be simple, attractive and mobile-friendly. I need it ASAP.',
  'I need a modern, mobile-friendly website with Home, About and Contact pages. It should be ready ASAP. I will provide the logo.',
  'Make me an online store to sell handmade candles. Budget is 20k. Deadline 30 December. Payments via UPI.',
]

const SAMPLE: [string, 'plain' | Status][] = [
  ['“Build a ', 'plain'], ['modern', 'unclear'], [' website. Keep it ', 'plain'], ['simple', 'unclear'],
  [' and ', 'plain'], ['mobile-friendly', 'confirmed'], ['. I need it ', 'plain'], ['ASAP', 'unclear'], ['.”', 'plain'],
]

const GROUPS: { key: Status; title: string; dot: string; bg: string }[] = [
  { key: 'confirmed', title: 'Confirmed', dot: 'bg-leaf', bg: 'bg-[#e6f1e7]' },
  { key: 'unclear', title: 'Unclear', dot: 'bg-honey', bg: 'bg-[#fbefd8]' },
  { key: 'missing', title: 'Missing', dot: 'bg-brick', bg: 'bg-[#f6dedc]' },
]

type Theme = 'cream' | 'red' | 'light' | 'dark'
const SECTIONS: { id: string; theme: Theme }[] = [
  { id: 'top', theme: 'cream' }, { id: 'how', theme: 'red' },
  { id: 'tool', theme: 'light' }, { id: 'about', theme: 'dark' },
]

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text) } catch {
    const ta = document.createElement('textarea'); ta.value = text
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove()
  }
}

function Highlighted({ text, items }: { text: string; items: Item[] }) {
  const spans = items.filter((i) => i.span).sort((a, b) => a.span!.start - b.span!.start)
  const parts: React.ReactNode[] = []
  let cur = 0, n = 0
  for (const it of spans) {
    const { start, end } = it.span!
    if (start < cur) continue
    parts.push(text.slice(cur, start))
    parts.push(
      <mark key={it.id} className={`mk mk-${it.status} text-inherit`} title={it.label}
        style={{ animationDelay: `${300 + n++ * 140}ms` }}>{text.slice(start, end)}</mark>,
    )
    cur = end
  }
  parts.push(text.slice(cur))
  return <p className="whitespace-pre-wrap text-[17px] leading-[1.75]">{parts}</p>
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button className="pill pill-sm"
      onClick={async () => { await copy(text); setDone(true); setTimeout(() => setDone(false), 1500) }}>
      {done ? 'Copied' : label}
    </button>
  )
}

const Dash = ({ on }: { on: number }) => (
  <span aria-hidden className="flex gap-2">
    {[0, 1, 2, 3].map((i) => <i key={i} className="block h-[2px] w-6 bg-current" style={{ opacity: i === on ? 1 : .25 }} />)}
  </span>
)

export default function App() {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [brief, setBrief] = useState('')
  const [checks, setChecks] = useState<Check[]>([])
  const [qText, setQText] = useState('')
  const [tab, setTab] = useState<'brief' | 'checklist' | 'questions'>('brief')
  const [active, setActive] = useState(0)
  const resultRef = useRef<HTMLDivElement>(null)

  // nav colour follows whichever section sits under the bar
  useEffect(() => {
    const onScroll = () => {
      const y = 40
      let idx = 0
      SECTIONS.forEach((s, i) => {
        const el = document.getElementById(s.id)
        if (el && el.getBoundingClientRect().top <= y) idx = i
      })
      setActive(idx)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })

  function useExample(n: number) { setText(EXAMPLES[n]); setError('') }

  async function run() {
    setError(''); setLoading(true)
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 70000)
      const r = await fetch(`${API}/api/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }), signal: ctrl.signal,
      })
      clearTimeout(timer)
      if (!r.ok) throw new Error(r.status === 422 ? 'Paste a request of 15 to 2000 characters.' : 'The server hit an error. Try again.')
      const data: Result = await r.json()
      setRes(data); setBrief(data.brief_markdown); setChecks(data.checklist)
      setQText(data.questions.map((q, n) => `${n + 1}. [${q.priority}] ${q.text}`).join('\n'))
      setTab('brief')
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
    } catch (e) {
      setError(e instanceof Error && e.name !== 'AbortError' ? e.message
        : 'The server is waking up. Wait 30 seconds, then click Analyze again.')
    } finally { setLoading(false) }
  }

  const checklistText = checks.map((c) => `${c.done ? '[x]' : '[ ]'} ${c.text}`).join('\n')
  const count = (s: Status) => res?.items.filter((i) => i.status === s).length ?? 0
  const theme = SECTIONS[active].theme

  return (
    <div className="min-h-screen">
      {/* NAV */}
      <nav className="nav fixed inset-x-0 top-0 z-50 h-[68px]" data-theme={theme === 'cream' ? undefined : theme}>
        <button onClick={() => go('top')} className="serif absolute left-1/2 top-3 -translate-x-1/2 text-center leading-none">
          <span className="block text-[26px] tracking-tight md:text-[30px]">BRIEFREADY</span>
          <span className="mt-[6px] block text-[8.5px] font-medium tracking-[.34em]">CLEAR BRIEFS, FROM VAGUE REQUESTS</span>
        </button>
        <div className="absolute left-5 top-[22px] hidden gap-8 text-[16px] md:flex lg:left-11">
          <button onClick={() => go('how')}>How it works</button>
          <button onClick={() => go('tool')}>Try it</button>
        </div>
        <div className="absolute right-5 top-[22px] hidden gap-8 text-[16px] md:flex lg:right-11">
          <button onClick={() => go('about')}>Why trust it</button>
          <button onClick={() => go('tool')} className="font-semibold">Analyze a brief</button>
        </div>
        <i className="absolute bottom-0 left-5 right-[calc(50%+120px)] h-px bg-current opacity-30 lg:left-11" />
        <i className="absolute bottom-0 left-[calc(50%+120px)] right-5 h-px bg-current opacity-30 lg:right-11" />
      </nav>

      {/* progress dashes, like the reference */}
      <div className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 mix-blend-difference text-white"><Dash on={active} /></div>

      {/* HERO */}
      <section id="top" className="sec-hero relative flex min-h-screen items-center overflow-hidden px-5 pb-24 pt-28 lg:px-11">
        <div className="mx-auto grid w-full max-w-[1300px] items-center gap-12 lg:grid-cols-[1.25fr_1fr]">
          <div className="relative">
            <h1 className="text-[clamp(44px,8.2vw,112px)] uppercase leading-[1.02] tracking-[-.01em]">
              Say it<br />clearly
            </h1>
            <span className="sticker float" style={{ ['--r' as string]: '-6deg', transform: 'rotate(-6deg)', top: '8%', left: '58%', animationDelay: '.5s' }}>vague</span>
            <span className="sticker" style={{ transform: 'rotate(4deg)', top: '62%', left: '47%', animationDelay: '.8s' }}>ASAP?</span>
            <span className="sticker" style={{ transform: 'rotate(-3deg)', top: '88%', left: '8%', animationDelay: '1.1s' }}>asked, not guessed</span>
          </div>
          <div className="max-w-[420px]">
            <p className="text-[19px] leading-[1.6]">
              Paste a client message. BriefReady separates what they actually said from what is unclear or missing, and quotes their exact words as proof.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button className="pill pill-fill" onClick={() => go('tool')}>Analyze a brief</button>
              <button className="pill" onClick={() => go('how')}>How it works</button>
            </div>
            <blockquote className="mt-10 rounded-2xl bg-white/60 p-5 text-[16px] leading-[1.8] shadow-[0_10px_30px_-12px_rgba(42,15,13,.25)]">
              {SAMPLE.map(([t, s], i) => s === 'plain' ? <span key={i}>{t}</span> :
                <mark key={i} className={`mk mk-${s} text-inherit`} style={{ animationDelay: `${700 + i * 160}ms` }}>{t}</mark>)}
            </blockquote>
          </div>
        </div>
      </section>

      {/* MARQUEE of real vague words */}
      <div className="overflow-hidden bg-ink py-4 text-cream" aria-hidden>
        <div className="marquee serif text-[22px]">
          {[0, 1].map((k) => (
            <span key={k} className="flex shrink-0 gap-10 pr-10">
              {['modern', 'simple', 'attractive', 'ASAP', 'clean', 'user-friendly', 'premium', 'soon', 'fast', 'pop'].map((w) => <span key={w}>“{w}”</span>)}
            </span>
          ))}
        </div>
      </div>

      {/* HOW */}
      <section id="how" className="sec-red px-5 py-24 lg:px-11">
        <div className="mx-auto max-w-[1300px]">
          <h2 className="max-w-[760px] text-[clamp(36px,5.6vw,76px)] uppercase leading-[1.08]">Red flags,<br />found in seconds</h2>
          <ol className="mt-14 grid gap-10 md:grid-cols-3">
            {[
              ['Paste the message', 'Drop in the request exactly as the client wrote it. Nothing is rewritten.'],
              ['See the evidence', 'Every confirmed item is tied to a quote that exists word for word in the original.'],
              ['Send the questions', 'Get a draft brief, a checklist and prioritised questions. Edit and copy them.'],
            ].map(([t, d], i) => (
              <li key={t} className="border-t border-[#f6eadb]/40 pt-6">
                <span className="serif text-[44px] opacity-60">{i + 1}</span>
                <h3 className="mt-3 text-[26px]">{t}</h3>
                <p className="mt-3 max-w-[340px] text-[17px] leading-[1.65] opacity-90">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* TOOL */}
      <section id="tool" className="sec-tool px-5 pb-24 pt-28 lg:px-11">
        <div className="mx-auto max-w-[1300px]">
          <h2 className="text-[clamp(34px,5vw,64px)] uppercase leading-[1.08]">Paste the request</h2>
          <div className="mt-8 rounded-[28px] bg-white p-5 shadow-[0_20px_50px_-20px_rgba(42,15,13,.3)] md:p-8">
            <label htmlFor="req" className="sr-only">Client request</label>
            <textarea id="req" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Build a modern website for my business. It should be simple, attractive and mobile-friendly. I need it ASAP."
              className="h-40 w-full resize-none rounded-2xl border border-ink/15 bg-cream2 p-4 text-[17px] leading-[1.6] outline-none focus:border-brick" />
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="pill pill-fill" disabled={loading || text.trim().length < 15} onClick={run}>
                {loading ? 'Analysing…' : 'Analyze brief'}
              </button>
              <span className="text-sm opacity-60">{text.length}/2000</span>
              <span className="ml-auto hidden text-sm opacity-60 sm:inline">No message handy?</span>
              {EXAMPLES.map((_, n) => <button key={n} className="pill pill-sm" onClick={() => useExample(n)}>Example {n + 1}</button>)}
            </div>
            {error && <p role="alert" className="mt-4 rounded-xl bg-[#f6dedc] p-3 text-brick">{error}</p>}
          </div>

          {res && (
            <div ref={resultRef} className="rise mt-14 scroll-mt-24">
              <h2 className="text-[clamp(30px,4.4vw,56px)] uppercase leading-[1.08]">Your brief is ready</h2>
              <div className="mt-5 flex flex-wrap gap-3">
                {GROUPS.map((g) => (
                  <span key={g.key} className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${g.bg}`}>
                    <i className={`h-2.5 w-2.5 rounded-full ${g.dot}`} />{count(g.key)} {g.title.toLowerCase()}
                  </span>
                ))}
              </div>
              {res.notes.length > 0 && (
                <p className="mt-4 text-sm opacity-70">
                  <b>{res.mode === 'ai' ? 'AI with evidence check' : 'Rule-based analysis'}.</b> {res.notes.join(' ')}
                </p>
              )}

              <div className="mt-8 grid gap-6 lg:grid-cols-3">
                <section className="rounded-[24px] bg-white p-6 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]">
                  <h3 className="mb-3 text-[22px]">The client’s words</h3>
                  <Highlighted text={res.original} items={res.items} />
                  <p className="mt-4 text-xs opacity-60">Highlights are the exact words used as evidence.</p>
                </section>

                <section className="space-y-4">
                  {GROUPS.map((g) => {
                    const list = res.items.filter((i) => i.status === g.key)
                    return (
                      <div key={g.key} className={`rounded-[24px] p-5 ${g.bg}`}>
                        <h3 className="flex items-center gap-2 text-[20px]"><i className={`h-3 w-3 rounded-full ${g.dot}`} />{g.title} ({list.length})</h3>
                        <ul className="mt-2 space-y-2 text-[15px]">
                          {list.map((i) => (
                            <li key={i.id}>
                              <b>{i.label}</b>
                              {i.evidence && <span className="opacity-70"> – “{i.evidence}”</span>}
                              {g.key !== 'confirmed' && i.why && <div className="text-xs opacity-60">{i.why}</div>}
                            </li>
                          ))}
                          {list.length === 0 && <li className="opacity-60">Nothing here</li>}
                        </ul>
                      </div>
                    )
                  })}
                </section>

                <section className="rounded-[24px] bg-white p-6 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]">
                  <div role="tablist" className="mb-4 flex gap-2">
                    {(['brief', 'checklist', 'questions'] as const).map((t) => (
                      <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                        className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize transition-colors ${tab === t ? 'bg-ink text-cream' : 'bg-cream hover:bg-peach/60'}`}>{t}</button>
                    ))}
                  </div>
                  {tab === 'brief' && (<>
                    <textarea className="h-96 w-full resize-none rounded-2xl border border-ink/15 bg-cream2 p-3 font-mono text-[13px]"
                      value={brief} onChange={(e) => setBrief(e.target.value)} />
                    <div className="mt-3 flex gap-2">
                      <CopyBtn text={brief} label="Copy brief" />
                      <button className="pill pill-sm" onClick={() => {
                        const a = document.createElement('a')
                        a.href = URL.createObjectURL(new Blob([brief], { type: 'text/markdown' }))
                        a.download = 'project-brief.md'; a.click()
                      }}>Download .md</button>
                    </div>
                  </>)}
                  {tab === 'checklist' && (<>
                    <ul className="max-h-96 space-y-2 overflow-auto">
                      {checks.map((c, n) => (
                        <li key={n} className="flex items-center gap-3">
                          <input type="checkbox" className="h-4 w-4 accent-[#8e2a2c]" checked={c.done}
                            onChange={() => setChecks(checks.map((x, k) => (k === n ? { ...x, done: !x.done } : x)))} />
                          <input className={`flex-1 rounded-lg border border-ink/15 bg-cream2 px-3 py-1.5 text-sm ${c.tbc ? 'text-honey' : ''}`} value={c.text}
                            onChange={(e) => setChecks(checks.map((x, k) => (k === n ? { ...x, text: e.target.value } : x)))} />
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3"><CopyBtn text={checklistText} label="Copy checklist" /></div>
                  </>)}
                  {tab === 'questions' && (<>
                    <textarea className="h-96 w-full resize-none rounded-2xl border border-ink/15 bg-cream2 p-3 text-sm"
                      value={qText} onChange={(e) => setQText(e.target.value)} />
                    <div className="mt-3"><CopyBtn text={qText} label="Copy questions" /></div>
                  </>)}
                </section>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ABOUT / FOOTER */}
      <section id="about" className="sec-dark px-5 py-24 lg:px-11">
        <div className="mx-auto max-w-[1300px]">
          <h2 className="max-w-[820px] text-[clamp(34px,5.4vw,72px)] uppercase leading-[1.08]">The client’s words stay the source of truth</h2>
          <p className="mt-8 max-w-[560px] text-[18px] leading-[1.7] opacity-85">
            AI can suggest requirements, but nothing becomes Confirmed unless its quote appears in the original message. If the AI is unavailable, rule-based checks still produce a full result.
          </p>
          <p className="mt-16 text-xs opacity-50">AI assists. People review. Built by Team Vyora for the TryHackingMe hackathon.</p>
        </div>
      </section>

      {/* floating shortcut, like the chat bubble in the reference */}
      <button aria-label="Try an example" onClick={() => { useExample(0); go('tool') }}
        className="fixed bottom-5 right-5 z-40 grid h-[54px] w-[54px] place-items-center rounded-full bg-ink text-cream shadow-lg transition-transform hover:scale-105 md:right-8">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M12 3.5c-5 0-9 3.3-9 7.5 0 2.3 1.2 4.3 3.1 5.7L5.4 20.5l4.3-2.3c.7.2 1.5.3 2.3.3 5 0 9-3.4 9-7.5S17 3.5 12 3.5z" />
        </svg>
      </button>
    </div>
  )
}
