import { useState } from 'react'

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
const STYLE: Record<Status, { box: string; mark: string; title: string }> = {
  confirmed: { box: 'border-green-500 bg-green-50', mark: 'bg-green-200', title: 'text-green-700' },
  unclear: { box: 'border-amber-500 bg-amber-50', mark: 'bg-amber-200', title: 'text-amber-700' },
  missing: { box: 'border-red-500 bg-red-50', mark: 'bg-red-200', title: 'text-red-700' },
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

function Highlighted({ text, items }: { text: string; items: Item[] }) {
  const spans = items.filter((i) => i.span).sort((a, b) => a.span!.start - b.span!.start)
  const parts: React.ReactNode[] = []
  let cur = 0
  for (const it of spans) {
    const { start, end } = it.span!
    if (start < cur) continue
    parts.push(text.slice(cur, start))
    parts.push(
      <mark key={it.id} className={`${STYLE[it.status].mark} rounded px-0.5`} title={it.label}>
        {text.slice(start, end)}
      </mark>,
    )
    cur = end
  }
  parts.push(text.slice(cur))
  return <p className="whitespace-pre-wrap leading-relaxed">{parts}</p>
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      className="rounded bg-slate-800 px-3 py-1 text-sm text-white hover:bg-slate-700"
      onClick={async () => { await copy(text); setDone(true); setTimeout(() => setDone(false), 1500) }}
    >
      {done ? 'Copied!' : label}
    </button>
  )
}

export default function App() {
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [brief, setBrief] = useState('')
  const [checks, setChecks] = useState<Check[]>([])
  const [qText, setQText] = useState('')
  const [tab, setTab] = useState<'brief' | 'checklist' | 'questions'>('brief')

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
      if (!r.ok) throw new Error(r.status === 422 ? 'Please paste a request of 15-2000 characters.' : 'Server error. Try again.')
      const data: Result = await r.json()
      setRes(data); setBrief(data.brief_markdown); setChecks(data.checklist)
      setQText(data.questions.map((q, n) => `${n + 1}. [${q.priority}] ${q.text}`).join('\n'))
      setTab('brief')
    } catch (e) {
      setError(e instanceof Error && e.name !== 'AbortError' ? e.message : 'Server is waking up or unreachable. Wait 30 seconds and click Analyze again.')
    } finally { setLoading(false) }
  }

  const checklistText = checks.map((c) => `${c.done ? '[x]' : '[ ]'} ${c.text}`).join('\n')
  const groups: Status[] = ['confirmed', 'unclear', 'missing']

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-slate-900 px-6 py-4 text-white">
        <h1 className="text-2xl font-bold">BriefReady</h1>
        <p className="text-sm text-slate-300">From Unclear Requests to Clear Project Briefs.</p>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 p-4">
        <section className="rounded-lg bg-white p-4 shadow">
          <label className="mb-2 block font-semibold" htmlFor="req">1. Paste the client's request</label>
          <textarea id="req" className="h-32 w-full rounded border p-3" maxLength={2000} value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Build a modern website for my business. It should be simple, attractive and mobile-friendly. I need it ASAP." />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button className="rounded bg-blue-600 px-5 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              disabled={loading || text.trim().length < 15} onClick={run}>
              {loading ? 'Analysing...' : 'Analyze Brief'}
            </button>
            <span className="text-sm text-slate-500">{text.length}/2000</span>
            <span className="ml-auto text-sm text-slate-500">Try an example:</span>
            {EXAMPLES.map((ex, n) => (
              <button key={n} className="rounded border px-2 py-1 text-sm hover:bg-slate-100" onClick={() => setText(ex)}>Example {n + 1}</button>
            ))}
          </div>
          {error && <p className="mt-3 rounded bg-red-50 p-2 text-red-700">{error}</p>}
        </section>

        {res && (
          <>
            {res.notes.length > 0 && (
              <p className="rounded bg-blue-50 p-2 text-sm text-blue-800">
                Mode: <b>{res.mode === 'ai' ? 'AI + evidence verification' : 'Rule-based analysis'}</b>. {res.notes.join(' ')}
              </p>
            )}
            <div className="grid gap-4 lg:grid-cols-3">
              <section className="rounded-lg bg-white p-4 shadow">
                <h2 className="mb-2 font-semibold">Original request</h2>
                <Highlighted text={res.original} items={res.items} />
                <p className="mt-3 text-xs text-slate-500">Highlights show the client's exact words used as evidence.</p>
              </section>
              <section className="space-y-3">
                {groups.map((g) => {
                  const list = res.items.filter((i) => i.status === g)
                  return (
                    <div key={g} className={`rounded-lg border-l-4 p-3 shadow-sm ${STYLE[g].box}`}>
                      <h3 className={`font-bold capitalize ${STYLE[g].title}`}>{g} ({list.length})</h3>
                      <ul className="mt-1 space-y-1 text-sm">
                        {list.map((i) => (
                          <li key={i.id}>
                            <b>{i.label}</b>
                            {i.evidence && <span className="text-slate-600"> - "{i.evidence}"</span>}
                            {g !== 'confirmed' && i.why && <div className="text-xs text-slate-500">{i.why}</div>}
                          </li>
                        ))}
                        {list.length === 0 && <li className="text-slate-500">Nothing here</li>}
                      </ul>
                    </div>
                  )
                })}
              </section>
              <section className="rounded-lg bg-white p-4 shadow">
                <div className="mb-3 flex gap-2">
                  {(['brief', 'checklist', 'questions'] as const).map((t) => (
                    <button key={t} onClick={() => setTab(t)}
                      className={`rounded px-3 py-1 capitalize ${tab === t ? 'bg-blue-600 text-white' : 'bg-slate-100'}`}>{t}</button>
                  ))}
                </div>
                {tab === 'brief' && (
                  <>
                    <textarea className="h-96 w-full rounded border p-2 font-mono text-sm" value={brief} onChange={(e) => setBrief(e.target.value)} />
                    <div className="mt-2 flex gap-2">
                      <CopyBtn text={brief} label="Copy brief" />
                      <button className="rounded border px-3 py-1 text-sm" onClick={() => {
                        const a = document.createElement('a')
                        a.href = URL.createObjectURL(new Blob([brief], { type: 'text/markdown' }))
                        a.download = 'project-brief.md'; a.click()
                      }}>Download .md</button>
                    </div>
                  </>
                )}
                {tab === 'checklist' && (
                  <>
                    <ul className="space-y-2">
                      {checks.map((c, n) => (
                        <li key={n} className="flex items-center gap-2">
                          <input type="checkbox" checked={c.done}
                            onChange={() => setChecks(checks.map((x, k) => (k === n ? { ...x, done: !x.done } : x)))} />
                          <input className={`flex-1 rounded border px-2 py-1 text-sm ${c.tbc ? 'text-amber-700' : ''}`} value={c.text}
                            onChange={(e) => setChecks(checks.map((x, k) => (k === n ? { ...x, text: e.target.value } : x)))} />
                        </li>
                      ))}
                    </ul>
                    <div className="mt-2"><CopyBtn text={checklistText} label="Copy checklist" /></div>
                  </>
                )}
                {tab === 'questions' && (
                  <>
                    <textarea className="h-96 w-full rounded border p-2 text-sm" value={qText} onChange={(e) => setQText(e.target.value)} />
                    <div className="mt-2"><CopyBtn text={qText} label="Copy questions" /></div>
                  </>
                )}
              </section>
            </div>
          </>
        )}
      </main>
      <footer className="p-4 text-center text-xs text-slate-500">
        AI assists. People review. The client's words remain the source of truth.
      </footer>
    </div>
  )
}
