import { useEffect, useRef, useState } from 'react'
import { appendClarified, applyReply, makeClarifyToken } from './lib/clarify'
import { copyText } from './lib/copy'
import { MAX_LINK_CHARS } from './lib/share'
import { addVersion, statusChanges, type VItem, type Version } from './lib/versions'
import { diffLines, diffStats } from './lib/diff'
import { AnalysingStatus, CountUp, Reveal, ScrollProgress, SplitHeadline } from './anim'
import { makeShareUrl } from './lib/shareBrief'
import type { Session } from '@supabase/supabase-js'
import { AuthModal } from './AuthModal'
import { AccountModal } from './AccountModal'
import { cloudEnabled, getSession, onAuth, pullBriefs, pushBriefs, removeBrief, signOut } from './lib/cloud'

const API: string = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

type Status = 'confirmed' | 'unclear' | 'missing'
const band = (n = 0) => (n >= 80 ? 'High' : n >= 60 ? 'Medium' : 'Low')
interface Item {
  id: string; status: Status; label: string; evidence?: string | null
  span?: { start: number; end: number } | null; why?: string | null
  question?: string | null; priority: string; confidence?: number; source?: string
}
interface Check { text: string; done: boolean; tbc: boolean }
interface Question { priority: string; text: string }
interface Result {
  original: string; project_type: string; mode: 'ai' | 'fallback'; notes: string[]
  items: Item[]; brief_markdown: string; checklist: Check[]; questions: Question[]
}

interface Saved {
  id: string; title: string; savedAt: number; text: string
  res: Result; brief: string; checks: Check[]; qText: string
  versions?: Version[]
}

const HISTORY_KEY = 'briefready.history.v1'
const CURRENT_KEY = 'briefready.current.v1'
const HISTORY_MAX = 20

function loadHistory(): Saved[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) return []
    const data = JSON.parse(raw)
    if (!Array.isArray(data)) return []
    return data.filter((h) => h && typeof h.id === 'string' && typeof h.text === 'string'
      && h.res && Array.isArray(h.res.items) && Array.isArray(h.checks)).slice(0, HISTORY_MAX)
  } catch { return [] }
}

function postAnalyze(url: string, text: string, signal: AbortSignal): Promise<Response> {
  const go = () => fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }), signal,
  })
  // one automatic retry if the server could not be reached (for example a cold start)
  return go().catch(async (e) => {
    if (signal.aborted) throw e
    await new Promise((r) => setTimeout(r, 3000))
    return go()
  })
}

function makeTitle(t: string) {
  const one = t.replace(/\s+/g, ' ').trim()
  return one.length > 50 ? one.slice(0, 50).trimEnd().replace(/[.,;:!?-]+$/, '') + '…' : one
}

function fmtDate(ms: number) {
  try {
    return new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  } catch { return '' }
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
  const [slow, setSlow] = useState(false)
  const runBusy = useRef(false)
  const [error, setError] = useState('')
  const [res, setRes] = useState<Result | null>(null)
  const [brief, setBrief] = useState('')
  const [exporting, setExporting] = useState('')
  const [exportMsg, setExportMsg] = useState('')
  const [clarifyLink, setClarifyLink] = useState('')
  const [clarifyMsg, setClarifyMsg] = useState('')
  const [replyCode, setReplyCode] = useState('')
  const [replyMsg, setReplyMsg] = useState('')
  const [replyBusy, setReplyBusy] = useState(false)
  const [checks, setChecks] = useState<Check[]>([])
  const [qText, setQText] = useState('')
  const [tab, setTab] = useState<'brief' | 'checklist' | 'questions'>('brief')
  const [active, setActive] = useState(0)
  const [history, setHistory] = useState<Saved[]>(loadHistory)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [storageOk, setStorageOk] = useState(true)
  const [cmpA, setCmpA] = useState('')
  const [cmpB, setCmpB] = useState('')
  const [confirmRestore, setConfirmRestore] = useState<string | null>(null)
  const [verMsg, setVerMsg] = useState('')
  const [shareMsg, setShareMsg] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [acctOpen, setAcctOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [cloudMsg, setCloudMsg] = useState('')
  const cloudReady = useRef(false)
  const CLOUD_FAIL = 'Saved on this device only (cloud unavailable).'

  // restore a sign-in after refresh and follow sign-in / sign-out
  useEffect(() => {
    if (!cloudEnabled) return
    let alive = true
    getSession().then((s) => { if (alive) setSession(s) }).catch(() => { /* guest */ })
    const off = onAuth((s) => { if (alive) setSession(s) })
    return () => { alive = false; off() }
  }, [])

  // ids of briefs known to exist in this account's cloud copy (tells "deleted elsewhere" apart from "new here")
  const syncKey = (u: string) => 'briefready.synced.' + u
  function readSynced(u: string): Set<string> {
    try { return new Set<string>(JSON.parse(localStorage.getItem(syncKey(u)) || '[]')) } catch { return new Set<string>() }
  }
  function writeSynced(u: string, ids: Iterable<string>) {
    try { localStorage.setItem(syncKey(u), JSON.stringify([...ids])) } catch { /* ignore */ }
  }

  // pull the cloud copy and merge: newer savedAt wins, and a brief that was synced before
  // but is gone from the cloud was deleted on another device, so it is dropped here too
  function pullMerge(u: string, alive: () => boolean) {
    return pullBriefs().then((rows) => {
      if (!alive()) return
      const cloud = (rows as unknown as Saved[]).filter(
        (x) => x && typeof x.id === 'string' && typeof x.text === 'string' && x.res && typeof x.savedAt === 'number')
      const cloudIds = new Set(cloud.map((x) => x.id))
      const synced = readSynced(u)
      setHistory((local) => {
        const map = new Map<string, Saved>()
        for (const x of local) {
          if (synced.has(x.id) && !cloudIds.has(x.id)) continue
          map.set(x.id, x)
        }
        for (const x of cloud) {
          const o = map.get(x.id)
          if (!o || x.savedAt > o.savedAt) map.set(x.id, x)
        }
        return [...map.values()].sort((p, q) => q.savedAt - p.savedAt)
      })
      writeSynced(u, cloudIds)
    })
  }

  const uid = session?.user.id ?? null
  useEffect(() => {
    cloudReady.current = false
    if (!cloudEnabled || !uid) return
    let alive = true
    pullMerge(uid, () => alive)
      .then(() => { if (alive) { cloudReady.current = true; setCloudMsg('') } })
      .catch(() => { if (alive) setCloudMsg(CLOUD_FAIL) })
    const refresh = () => {
      if (document.visibilityState === 'visible' && cloudReady.current) pullMerge(uid, () => alive).catch(() => { /* keep local copy */ })
    }
    const timer = setInterval(refresh, 20000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      alive = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  // push changes after a short pause, only once the first pull has finished
  useEffect(() => {
    if (!cloudEnabled || !uid || !cloudReady.current) return
    const t = setTimeout(() => {
      pushBriefs(uid, history).then(() => { writeSynced(uid, [...readSynced(uid), ...history.map((x) => x.id)]); setCloudMsg('') }).catch(() => setCloudMsg(CLOUD_FAIL))
    }, 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, uid])

  async function doSignOut() {
    const u = session?.user.id ?? null
    let synced = true
    if (u && cloudReady.current) {
      try { await pushBriefs(u, history) } catch { synced = false }
    }
    cloudReady.current = false
    signOut().catch(() => { /* ignore */ })
    if (synced) {
      // privacy: the briefs live in the account, so remove this browser's copy (shared computers)
      setHistory([]); setCurrentId(null)
      try { localStorage.removeItem(CURRENT_KEY); if (u) localStorage.removeItem('briefready.synced.' + u) } catch { /* ignore */ }
    }
    setSession(null)
    setCloudMsg(synced ? '' : 'Signed out. The cloud could not be reached, so your briefs stay on this device only.')
  }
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

  // keep history in this browser; if storage is blocked the tool still works
  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); setStorageOk(true) } catch { setStorageOk(false) }
  }, [history])

  // remember which brief is open, so a refresh brings it back
  const [startId] = useState<string | null>(() => {
    try { return localStorage.getItem(CURRENT_KEY) } catch { return null }
  })
  useEffect(() => {
    if (!startId) return
    const h = history.find((x) => x.id === startId)
    if (h) {
      setText(h.text); setRes(h.res); setBrief(h.brief); setChecks(h.checks); setQText(h.qText)
      setCurrentId(h.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!currentId) return
    try { localStorage.setItem(CURRENT_KEY, currentId) } catch { /* storage blocked: skip */ }
  }, [currentId])

  // edits to the open brief are saved back to its history entry
  useEffect(() => {
    if (!currentId) return
    const t = setTimeout(() => {
      setHistory((h) => h.map((x) => (x.id === currentId ? { ...x, brief, checks, qText } : x)))
    }, 600)
    return () => clearTimeout(t)
  }, [brief, checks, qText, currentId])

  async function createClarifyLink() {
    if (!res) return
    setClarifyMsg(''); setClarifyLink('')
    if (res.items.every((i) => i.status === 'confirmed')) {
      setClarifyMsg('Everything is already confirmed. There is nothing to ask.')
      return
    }
    try {
      const token = await makeClarifyToken(res.original, makeTitle(res.original), res.items)
      const url = `${window.location.origin}${window.location.pathname}#/clarify/${token}`
      if (url.length > MAX_LINK_CHARS) {
        setClarifyMsg('This brief is too long for a link. Use the Questions tab and copy the questions instead.')
        return
      }
      setClarifyLink(url)
      await copyText(url)
      setClarifyMsg('Link copied. Send it to your client.')
    } catch {
      setClarifyMsg('Could not create the link. Use the Questions tab and copy the questions instead.')
    }
  }

  async function applyClientReply() {
    if (!res || replyBusy) return
    const code = replyCode.replace(/\s+/g, '')
    if (!code) { setReplyMsg('Paste the reply code first.'); return }
    setReplyBusy(true); setReplyMsg('')
    try {
      const out = await applyReply(code, res.original, res.items)
      if (!out.ok) { setReplyMsg(out.error); return }
      if (out.upgraded.length === 0) { setReplyMsg('No new answers in this reply, so nothing changed.'); return }
      const nClient = out.items.filter((i) => i.source === 'client_answer').length
      const newRes = { ...res, items: out.items, notes: [`Updated with the client's answers (${nClient} item(s) confirmed by the client).`] }
      const newBrief = appendClarified(brief, out.upgraded)
      const newChecks = [...checks]
      for (const u of out.upgraded) {
        const old = res.items.find((i) => i.id === u.id)
        const at = old ? newChecks.findIndex((c) => c.text === old.label + ': To be confirmed' || (old.source === 'client_answer' && c.text === old.label)) : -1
        const entry = { text: u.label, done: false, tbc: false }
        if (at >= 0) newChecks[at] = entry
        else newChecks.push(entry)
      }
      setRes(newRes); setBrief(newBrief); setChecks(newChecks)
      if (currentId) setHistory((h) => h.map((x) => (x.id === currentId ? { ...x, res: newRes, brief: newBrief, checks: newChecks, versions: addVersion(x.versions, 'Client answers added', newBrief, newRes.items, newChecks) } : x)))
      setReplyCode('')
      setReplyMsg(`${out.upgraded.length} item(s) confirmed from the client's answers.` + (out.skipped ? ` ${out.skipped} answer(s) were too vague to confirm.` : ''))
    } catch {
      setReplyMsg('Something went wrong reading that reply. Ask the client to copy it again.')
    } finally { setReplyBusy(false) }
  }

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })

  function useExample(n: number) { setText(EXAMPLES[n]); setError('') }

  async function run() {
    if (runBusy.current) return
    runBusy.current = true
    setError(''); setLoading(true); setSlow(false)
    const slowT = setTimeout(() => setSlow(true), 5000)
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 70000)
      const r = await postAnalyze(`${API}/api/analyze`, text, ctrl.signal)
      clearTimeout(timer)
      if (!r.ok) throw new Error(r.status === 422 ? 'Paste a request of 15 to 2000 characters.' : 'The server hit an error. Try again.')
      const data: Result = await r.json()
      setRes(data); setBrief(data.brief_markdown); setChecks(data.checklist)
      setQText(data.questions.map((q, n) => `${n + 1}. [${q.priority}] ${q.text}`).join('\n'))
      setTab('brief')
      const q = data.questions.map((x, n) => `${n + 1}. [${x.priority}] ${x.text}`).join('\n')
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      setCurrentId(id)
      setHistory((h) => [{ id, title: makeTitle(text), savedAt: Date.now(), text, res: data,
        brief: data.brief_markdown, checks: data.checklist, qText: q,
        versions: addVersion(undefined, 'Analysed', data.brief_markdown, data.items, data.checklist) }, ...h].slice(0, HISTORY_MAX))
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
    } catch (e) {
      setError(e instanceof TypeError ? 'Cannot reach the server. Check your connection, then click Analyze again.'
        : e instanceof Error && e.name !== 'AbortError' ? e.message
        : 'The server is taking too long. Wait 30 seconds, then click Analyze again.')
    } finally { clearTimeout(slowT); setSlow(false); runBusy.current = false; setLoading(false) }
  }

  function openSaved(h: Saved) {
    setCurrentId(null) // pause autosave while loading
    setText(h.text); setRes(h.res); setBrief(h.brief); setChecks(h.checks); setQText(h.qText)
    setTab('brief'); setError('')
    setTimeout(() => {
      setCurrentId(h.id)
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }
  function saveRename(id: string) {
    const t = renameVal.trim()
    if (t) setHistory((h) => h.map((x) => (x.id === id ? { ...x, title: t.slice(0, 80) } : x)))
    setRenaming(null)
  }
  function removeSaved(id: string) {
    setHistory((h) => h.filter((x) => x.id !== id))
    if (cloudEnabled && session) removeBrief(session.user.id, id).catch(() => setCloudMsg(CLOUD_FAIL))
    if (id === currentId) { setCurrentId(null); try { localStorage.removeItem(CURRENT_KEY) } catch { /* ignore */ } }
    setConfirmDel(null)
  }
  function clearAll() {
    setHistory([]); setCurrentId(null); setConfirmClear(false)
    if (cloudEnabled && session) {
      const u = session.user.id
      history.forEach((x) => { removeBrief(u, x.id).catch(() => setCloudMsg(CLOUD_FAIL)) })
    }
    try { localStorage.removeItem(CURRENT_KEY) } catch { /* ignore */ }
  }

  const curSaved = history.find((h) => h.id === currentId)
  const versions: Version[] = curSaved?.versions ?? []
  const sideOf = (id: string): { brief: string; items: VItem[] } | null => {
    if (id === 'now') return res ? { brief, items: res.items } : null
    const v = versions.find((x) => x.id === id)
    return v ? { brief: v.brief, items: v.items } : null
  }
  const aId = versions.some((v) => v.id === cmpA) ? cmpA : (versions[1]?.id ?? versions[0]?.id ?? '')
  const bId = cmpB === 'now' || versions.some((v) => v.id === cmpB) ? cmpB : 'now'
  const sideA = sideOf(aId)
  const sideB = sideOf(bId)
  const cmp = sideA && sideB ? { lines: diffLines(sideA.brief, sideB.brief), changes: statusChanges(sideA.items, sideB.items) } : null
  const cmpStats = cmp ? diffStats(cmp.lines) : null
  const verOptions = (
    <>
      <option value="now">Now (open brief)</option>
      {versions.map((v) => <option key={v.id} value={v.id}>{v.label} - {new Date(v.at).toLocaleString()}</option>)}
    </>
  )

  async function createShareLink() {
    if (!res) return
    setShareMsg('')
    try {
      const url = await makeShareUrl({
        title: makeTitle(res.original), brief,
        counts: { confirmed: count('confirmed'), unclear: count('unclear'), missing: count('missing') },
      })
      if (!url) { setShareMsg('This brief is too long for a link. Use Download instead.'); return }
      await copyText(url)
      setShareMsg('Read-only link copied. It contains the brief itself, so anyone with the link can read it and it cannot be revoked.')
    } catch {
      setShareMsg('Could not create the link. Use Download instead.')
    }
  }

  function saveVersion() {
    if (!curSaved || !res) return
    const next = addVersion(curSaved.versions, 'Saved by you', brief, res.items, checks)
    if (next === curSaved.versions) { setVerMsg('Nothing has changed since the last version.'); return }
    setHistory((h) => h.map((x) => (x.id === curSaved.id ? { ...x, versions: next } : x)))
    setVerMsg('Version saved.')
  }

  function restoreVersion(v: Version) {
    if (!curSaved || !res) return
    const byId = new Map(v.items.map((i) => [i.id, i]))
    const items = res.items.map((it) => { const o = byId.get(it.id); return o ? { ...it, ...o } : it })
    const newRes = { ...res, items }
    const checksNow = v.checks ?? checks
    let vs = addVersion(curSaved.versions, 'Before restore', brief, res.items, checks)
    vs = addVersion(vs, `Restored: ${v.label}`, v.brief, items, checksNow)
    setRes(newRes); setBrief(v.brief); setChecks(checksNow)
    setHistory((h) => h.map((x) => (x.id === curSaved.id ? { ...x, res: newRes, brief: v.brief, checks: checksNow, versions: vs } : x)))
    setConfirmRestore(null)
    setVerMsg('Restored. Your earlier text was kept as "Before restore".')
  }

  const checklistText = checks.map((c) => `${c.done ? '[x]' : '[ ]'} ${c.text}`).join('\n')
  const nonLatin = /[^\u0000-\u00FF\u2018-\u201D\u2013\u2014\u2022\u2026]/.test(brief)
  async function exportAs(kind: 'docx' | 'pdf') {
    if (exporting) return
    setExporting(kind); setExportMsg('')
    try {
      const m = await import('./lib/exports')
      const blob = kind === 'docx' ? await m.makeDocx(brief) : await m.makePdf(brief)
      m.downloadBlob(blob, `${m.fileSafe('project-brief')}.${kind}`)
    } catch {
      setExportMsg('Export failed. Use Copy brief or Download .md instead.')
    } finally { setExporting('') }
  }
  const count = (s: Status) => res?.items.filter((i) => i.status === s).length ?? 0
  const theme = SECTIONS[active].theme

  return (
    <div className="min-h-screen">
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} onDone={(s) => { setSession(s); setAuthOpen(false) }} />}
      {acctOpen && session && (
        <AccountModal
          email={session.user.email ?? 'Signed in'}
          userId={session.user.id}
          count={history.length}
          status={cloudMsg}
          onClose={() => setAcctOpen(false)}
          onSignOut={() => { setAcctOpen(false); doSignOut() }}
        />
      )}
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
        <div className="absolute right-5 top-[22px] hidden gap-4 text-[14px] md:flex lg:right-11 lg:gap-5 xl:gap-6 xl:text-[15px] 2xl:gap-8 2xl:text-[16px]">
          {history.length > 0 && <button onClick={() => go('history')} className="hidden lg:block">Recent briefs</button>}
          {cloudEnabled && (session
            ? <button onClick={() => setAcctOpen(true)} title={session.user.email ?? 'Account'}>Account</button>
            : <button onClick={() => setAuthOpen(true)}>Sign in</button>)}
          <button onClick={() => go('about')} className="hidden xl:block">Why trust it</button>
          <button onClick={() => go('tool')} className="font-semibold">Analyze a brief</button>
        </div>
        <i className="absolute bottom-0 left-5 right-[calc(50%+120px)] h-px bg-current opacity-30 lg:left-11" />
        <i className="absolute bottom-0 left-[calc(50%+120px)] right-5 h-px bg-current opacity-30 lg:right-11" />
        <button type="button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="mobile-menu"
          onClick={() => setMenuOpen((o) => !o)}
          className="absolute right-3 top-[14px] z-10 flex h-10 w-10 items-center justify-center rounded-full border border-current/30 md:hidden">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            {menuOpen ? <path d="M3 3l12 12M15 3L3 15" /> : <path d="M2 5h14M2 9h14M2 13h14" />}
          </svg>
        </button>
        {menuOpen && (
          <>
            <div className="fixed inset-0 md:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />
            <div id="mobile-menu" className="absolute right-3 top-[60px] z-10 w-[min(280px,calc(100vw-24px))] rounded-2xl bg-cream p-2 text-[17px] text-ink shadow-xl md:hidden">
              <button className="block w-full rounded-xl px-4 py-3 text-left hover:bg-peach/40" onClick={() => { setMenuOpen(false); go('how') }}>How it works</button>
              <button className="block w-full rounded-xl px-4 py-3 text-left hover:bg-peach/40" onClick={() => { setMenuOpen(false); go('tool') }}>Try it</button>
              {history.length > 0 && <button className="block w-full rounded-xl px-4 py-3 text-left hover:bg-peach/40" onClick={() => { setMenuOpen(false); go('history') }}>Recent briefs</button>}
              {cloudEnabled && (session
                ? <button className="block w-full rounded-xl px-4 py-3 text-left hover:bg-peach/40" onClick={() => { setMenuOpen(false); setAcctOpen(true) }}>Account ({(session.user.email ?? 'signed in').split('@')[0]})</button>
                : <button className="block w-full rounded-xl px-4 py-3 text-left hover:bg-peach/40" onClick={() => { setMenuOpen(false); setAuthOpen(true) }}>Sign in</button>)}
              <button className="block w-full rounded-xl px-4 py-3 text-left hover:bg-peach/40" onClick={() => { setMenuOpen(false); go('about') }}>Why trust it</button>
              <button className="block w-full rounded-xl px-4 py-3 text-left font-semibold hover:bg-peach/40" onClick={() => { setMenuOpen(false); go('tool') }}>Analyze a brief</button>
            </div>
          </>
        )}
      </nav>

      <ScrollProgress />

      {/* progress dashes, like the reference */}
      <div className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 mix-blend-difference text-white">{active !== 2 && <Dash on={active} />}</div>

      {/* HERO */}
      <section id="top" className="sec-hero relative flex min-h-screen items-center overflow-hidden px-5 pb-24 pt-28 lg:px-11">
        <i aria-hidden className="blob blob-a" /><i aria-hidden className="blob blob-b" />
        <div className="relative z-10 mx-auto grid w-full max-w-[1300px] items-center gap-12 lg:grid-cols-[1.25fr_1fr]">
          <div className="relative">
            <SplitHeadline lines={['Say it', 'clearly']} className="text-[clamp(44px,8.2vw,112px)] uppercase leading-[1.02] tracking-[-.01em]" />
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
              <Reveal as="li" key={t} delay={i * 140} className="border-t border-[#f6eadb]/40 pt-6">
                <span className="serif text-[44px] opacity-60">{i + 1}</span>
                <h3 className="mt-3 text-[26px]">{t}</h3>
                <p className="mt-3 max-w-[340px] text-[17px] leading-[1.65] opacity-90">{d}</p>
              </Reveal>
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
            <div className={`relative ${loading ? 'scanning' : ''}`}>
            <textarea id="req" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Build a modern website for my business. It should be simple, attractive and mobile-friendly. I need it ASAP."
              className="h-40 w-full resize-none rounded-2xl border border-ink/15 bg-cream2 p-4 text-[17px] leading-[1.6] outline-none focus:border-brick" />
            {loading && <i aria-hidden className="scan-line" />}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button className="pill pill-fill" disabled={loading || text.trim().length < 15} onClick={run}>
                {loading ? 'Analysing…' : 'Analyze brief'}
              </button>
              <span className={`text-sm ${text.length >= 1900 ? 'font-semibold text-[#8e2a2c]' : 'opacity-60'}`}>{text.length}/2000{text.length >= 2000 ? ' (limit reached)' : ''}</span>
              {text.trim().length > 0 && text.trim().length < 15 && <span role="status" className="text-sm text-[#8e2a2c]">Enter at least 15 characters.</span>}
              {loading && slow && <span role="status" className="text-sm opacity-80">Waking the server, this can take up to a minute...</span>}
              <span className="ml-auto hidden text-sm opacity-60 sm:inline">No message handy?</span>
              {EXAMPLES.map((_, n) => <button key={n} className="pill pill-sm" onClick={() => useExample(n)}>Example {n + 1}</button>)}
            </div>
            {loading && <div className="mt-4"><AnalysingStatus /></div>}
            {error && <p role="alert" className="mt-4 rounded-xl bg-[#f6dedc] p-3 text-brick">{error}</p>}
          </div>

          {res && (
            <div ref={resultRef} className="rise mt-14 scroll-mt-24">
              <h2 className="text-[clamp(30px,4.4vw,56px)] uppercase leading-[1.08]">Your brief is ready</h2>
              <div className="mt-5 flex flex-wrap gap-3">
                {GROUPS.map((g) => (
                  <span key={g.key} className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${g.bg}`}>
                    <i className={`h-2.5 w-2.5 rounded-full ${g.dot}`} /><CountUp to={count(g.key)} delay={200} /> {g.title.toLowerCase()}
                  </span>
                ))}
              </div>
              {count('confirmed') === 0 && count('unclear') === 0 && (
                <p role="status" className="mt-4 rounded-xl bg-[#f6dedc] p-3 text-sm text-brick">
                  No readable requirements found in this text. Try pasting the client's actual message.
                </p>
              )}
              {res.notes.length > 0 && (
                <p className="mt-4 text-sm opacity-70">
                  <b>{res.mode === 'ai' ? 'AI with evidence check' : 'Rule-based analysis'}.</b> {res.notes.join(' | ')}
                </p>
              )}

              <section aria-labelledby="ask-h" className="mt-8 rounded-[24px] bg-white p-6 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]">
                <h3 id="ask-h" className="text-[22px]">Ask the client</h3>
                <p className="mt-1 text-sm opacity-70">
                  Send a link with your open questions. The client answers on a page, with no sign-in. Paste their reply code below and the answered items become Confirmed.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button className="pill pill-sm pill-fill" onClick={createClarifyLink}>Create client link</button>
                  {clarifyMsg && <span role="status" className="text-sm opacity-80">{clarifyMsg}</span>}
                </div>
                {clarifyLink && (
                  <input readOnly aria-label="Client link" value={clarifyLink} onFocus={(e) => e.currentTarget.select()}
                    className="mt-3 w-full rounded-xl border border-ink/15 bg-cream2 px-3 py-2 font-mono text-xs" />
                )}
                <label htmlFor="reply-code" className="mt-5 block text-sm font-semibold">Reply code from the client</label>
                <textarea id="reply-code" rows={2} value={replyCode} onChange={(e) => { setReplyCode(e.target.value); setReplyMsg('') }}
                  placeholder="Paste the code the client sent back"
                  className="mt-1 w-full resize-none rounded-xl border border-ink/15 bg-cream2 px-3 py-2 font-mono text-xs outline-none focus:border-[#8e2a2c]" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button className="pill pill-sm" disabled={replyBusy || !replyCode.trim()} onClick={applyClientReply}>
                    {replyBusy ? 'Reading...' : 'Add client reply'}
                  </button>
                  {replyMsg && <span role="status" className="text-sm opacity-80">{replyMsg}</span>}
                </div>
              </section>

              <div className="mt-8 grid gap-6 lg:grid-cols-3">
                <section className="rounded-[24px] bg-white p-6 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]">
                  <h3 className="mb-3 text-[22px]">The client’s words</h3>
                  <Highlighted text={res.original} items={res.items} />
                  <p className="mt-4 text-xs opacity-60">Highlights are the exact words used as evidence.</p>
                </section>

                <section className="space-y-4">
                  {GROUPS.map((g, gi) => {
                    const list = res.items.filter((i) => i.status === g.key)
                    return (
                      <div key={g.key} className={`rise lift rounded-[24px] p-5 ${g.bg}`} style={{ animationDelay: `${250 + gi * 170}ms` }}>
                        <h3 className="flex items-center gap-2 text-[20px]"><i className={`h-3 w-3 rounded-full ${g.dot}`} />{g.title} <span className="font-sans text-[16px]">({list.length})</span></h3>
                        <ul className="mt-2 space-y-2 text-[15px]">
                          {list.map((i) => (
                            <li key={i.id}>
                              <b>{i.label}</b>{i.confidence != null && <span className="ml-2 rounded-full border border-current/30 px-2 py-0.5 align-middle text-[11px] font-semibold opacity-80" title="How well the evidence supports this item (not a probability)">{band(i.confidence)} {i.confidence}</span>}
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
                    <div className="mt-3 flex gap-2 flex-wrap">
                      <CopyBtn text={brief} label="Copy brief" />
                      <button className="pill pill-sm" onClick={() => {
                        const a = document.createElement('a')
                        a.href = URL.createObjectURL(new Blob([brief], { type: 'text/markdown' }))
                        a.download = 'project-brief.md'; a.click()
                      }}>Download .md</button>
                      <button className="pill pill-sm" disabled={!!exporting} onClick={() => exportAs('docx')}>{exporting === 'docx' ? 'Preparing...' : 'Download .docx'}</button>
                      <button className="pill pill-sm" disabled={!!exporting} onClick={() => exportAs('pdf')}>{exporting === 'pdf' ? 'Preparing...' : 'Download .pdf'}</button>
                      <button className="pill pill-sm" onClick={createShareLink}>Copy share link</button>
                      {shareMsg && <span role="status" className="basis-full text-xs opacity-80">{shareMsg}</span>}
                      {exportMsg && <span role="alert" className="basis-full text-sm text-[#8e2a2c]">{exportMsg}</span>}
                      {nonLatin && <span className="basis-full text-xs opacity-70">The PDF cannot draw non-English letters (they show as ?). Use .docx for those.</span>}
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

              {curSaved && (
                <section aria-labelledby="ver-h" className="mt-8 rounded-[24px] bg-white p-6 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)]">
                  <h3 id="ver-h" className="text-[22px]">Version history</h3>
                  <p className="mt-1 text-sm opacity-70">A version is saved after Analyze and after a client reply. Versions stay in this browser (latest 20).</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button className="pill pill-sm pill-fill" onClick={saveVersion}>Save version</button>
                    {verMsg && <span role="status" className="text-sm opacity-80">{verMsg}</span>}
                  </div>
                  {versions.length === 0 ? (
                    <p className="mt-4 text-sm opacity-70">No versions yet. Click Save version to keep this state.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-ink/10">
                      {versions.map((v) => (
                        <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                          <span><b>{v.label}</b> <span className="opacity-70">{new Date(v.at).toLocaleString()}</span></span>
                          {confirmRestore === v.id ? (
                            <span className="flex flex-wrap items-center gap-2">
                              <span>Replace the open brief with this version? Your current text is kept as a version first.</span>
                              <button className="pill pill-sm pill-fill" onClick={() => restoreVersion(v)}>Yes, restore</button>
                              <button className="pill pill-sm" onClick={() => setConfirmRestore(null)}>Cancel</button>
                            </span>
                          ) : (
                            <span className="flex gap-2">
                              <button className="pill pill-sm" onClick={() => { setCmpA(v.id); setCmpB('now'); setVerMsg('') }}>Compare with now</button>
                              <button className="pill pill-sm" onClick={() => setConfirmRestore(v.id)}>Restore</button>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {versions.length > 0 && (
                    <div className="mt-5">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-sm font-semibold">Compare A
                          <select className="mt-1 w-full rounded-xl border border-ink/15 bg-cream2 px-3 py-2 text-sm font-normal" value={aId} onChange={(e) => setCmpA(e.target.value)}>{verOptions}</select>
                        </label>
                        <label className="text-sm font-semibold">with B
                          <select className="mt-1 w-full rounded-xl border border-ink/15 bg-cream2 px-3 py-2 text-sm font-normal" value={bId} onChange={(e) => setCmpB(e.target.value)}>{verOptions}</select>
                        </label>
                      </div>
                      {cmp && cmpStats && (
                        <div className="mt-4">
                          <p role="status" className="text-sm font-semibold">
                            {cmpStats.added === 0 && cmpStats.removed === 0 ? 'These two are identical.' : `${cmpStats.added} line(s) added, ${cmpStats.removed} removed`}
                          </p>
                          {cmp.changes.length > 0 && (
                            <ul className="mt-2 list-disc pl-5 text-sm">
                              {cmp.changes.map((c, k) => <li key={k}><b>{c.label}</b>: {c.from} -&gt; {c.to}</li>)}
                            </ul>
                          )}
                          <div className="mt-3 max-h-80 overflow-auto rounded-2xl border border-ink/15 bg-cream2 p-3 font-mono text-xs">
                            {cmp.lines.map((l, k) => (
                              <div key={k} className={`whitespace-pre-wrap ${l.t === 'add' ? 'bg-green-100 text-green-900' : l.t === 'del' ? 'bg-red-100 text-red-900' : 'opacity-70'}`}>
                                {l.t === 'add' ? '+ ' : l.t === 'del' ? '- ' : '  '}{l.s}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* HISTORY (saved in this browser, no login) */}
          {(history.length > 0 || !storageOk) && (
            <div id="history" className="mt-16 scroll-mt-24">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="text-[clamp(26px,3.6vw,44px)] uppercase leading-[1.08]">Recent briefs</h2>
                {history.length > 0 && (confirmClear ? (
                  <span className="flex items-center gap-2 text-sm">
                    Delete all {history.length}?
                    <button className="pill pill-sm" onClick={clearAll}>Yes, delete</button>
                    <button className="pill pill-sm" onClick={() => setConfirmClear(false)}>Cancel</button>
                  </span>
                ) : <button className="pill pill-sm" onClick={() => setConfirmClear(true)}>Clear all</button>)}
              </div>
              <p className="mt-2 text-sm opacity-70">{session
                ? 'Synced to your account (' + (session.user.email ?? 'signed in') + '). Only you can read these briefs.'
                : 'Saved in this browser only. No account needed, and nothing is sent to a server.'}</p>
              {cloudEnabled && (
                <p className="mt-2 text-sm">
                  {session
                    ? <button className="pill pill-sm" onClick={doSignOut}>Sign out</button>
                    : <button className="pill pill-sm" onClick={() => setAuthOpen(true)}>Sign in (optional)</button>}
                  {cloudMsg && <span role="status" className="ml-3 opacity-80">{cloudMsg}</span>}
                </p>
              )}
              {!storageOk && <p role="alert" className="mt-3 rounded-xl bg-[#fbefd8] p-3 text-sm">This browser blocked saving, so history will disappear when you close the page. The tool still works.</p>}
              <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {history.map((h) => {
                  const c = (s: Status) => h.res.items.filter((i) => i.status === s).length
                  return (
                    <li key={h.id} className={`flex flex-col rounded-[24px] bg-white p-5 shadow-[0_14px_36px_-18px_rgba(42,15,13,.3)] ${h.id === currentId ? 'ring-2 ring-brick' : ''}`}>
                      {renaming === h.id ? (
                        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); saveRename(h.id) }}>
                          <input autoFocus aria-label="Brief name" maxLength={80} value={renameVal} onChange={(e) => setRenameVal(e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-ink/15 bg-cream2 px-3 py-1.5 text-sm" />
                          <button type="submit" className="pill pill-sm">Save</button>
                        </form>
                      ) : <h3 className="text-[18px] leading-snug">{h.title}</h3>}
                      <p className="mt-1 text-xs opacity-60">{fmtDate(h.savedAt)}</p>
                      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                        <span className="text-leaf">{c('confirmed')} confirmed</span>
                        <span className="text-honey">{c('unclear')} unclear</span>
                        <span className="text-brick">{c('missing')} missing</span>
                      </p>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <button className="pill pill-sm pill-fill" onClick={() => openSaved(h)}>Open</button>
                        <button className="pill pill-sm" onClick={() => { setRenaming(h.id); setRenameVal(h.title) }}>Rename</button>
                        {confirmDel === h.id ? (<>
                          <button className="pill pill-sm" onClick={() => removeSaved(h.id)}>Yes, delete</button>
                          <button className="pill pill-sm" onClick={() => setConfirmDel(null)}>Cancel</button>
                        </>) : <button className="pill pill-sm" onClick={() => setConfirmDel(h.id)}>Delete</button>}
                      </div>
                    </li>
                  )
                })}
              </ul>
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
