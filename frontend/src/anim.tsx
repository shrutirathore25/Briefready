import { memo, useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'

/* No extra packages: everything here is plain React + CSS + requestAnimationFrame. */

export const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const finePointer = () =>
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

/* ───────── TiltText: text whose letters (headings) or words (paragraphs) turn in 3D toward the cursor / finger / phone tilt ─────────
   One shared engine drives every TiltText on the page: a single requestAnimationFrame loop, a soft spring per unit,
   and it only touches text that is on screen. To switch the tilt off everywhere, set TILT_ON to false. */
export const TILT_ON = true

const STIFFNESS = 170   // spring: higher = snappier
const DAMPING = 15      // spring: lower = bouncier

interface Unit { el: HTMLElement; rx: number; ry: number; vx: number; vy: number; cx: number; cy: number; wx: number; wy: number; on: boolean }
interface Group { units: Unit[]; max: number; floor: number; reach: number; visible: boolean; at: number }

const groups = new Set<Group>()
let ptr: { x: number; y: number; touch: boolean } | null = null // client coordinates; null = nobody pointing
let tiltIn: { x: number; y: number } | null = null              // phone motion, -1..1
let raf = 0, last = 0, attached = false, orient = false

const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v))

function measure(g: Group) {
  const sx = window.scrollX, sy = window.scrollY
  for (const u of g.units) {
    const b = u.el.getBoundingClientRect()
    u.cx = b.left + b.width / 2 + sx
    u.cy = b.top + b.height / 2 + sy
  }
  g.at = performance.now()
}

function frame(now: number) {
  const dt = Math.min(0.033, (now - last) / 1000 || 0.016)
  last = now
  const px = ptr ? ptr.x + window.scrollX : 0, py = ptr ? ptr.y + window.scrollY : 0
  let moving = false
  groups.forEach((g) => {
    if (!g.visible) return
    if (now - g.at > 1000) measure(g) // layout can shift (results appear, fonts load)
    for (const u of g.units) {
      let tx = 0, ty = 0
      if (ptr) {
        const dx = px - u.cx, dy = py - u.cy
        const d = Math.hypot(dx, dy)
        const near = g.floor + (1 - g.floor) * Math.exp(-d / g.reach) // closer text turns further
        const k = near / Math.sqrt(d * d + 1600)                       // smooth even when the cursor is on top
        ty = clamp(dx * k * g.max, g.max)    // rotateY: face left / right
        tx = clamp(-dy * k * g.max, g.max)   // rotateX: face up / down
      } else if (tiltIn) { tx = tiltIn.x * g.max * 0.6; ty = tiltIn.y * g.max * 0.6 }
      u.vx += (STIFFNESS * (tx - u.rx) - DAMPING * u.vx) * dt
      u.vy += (STIFFNESS * (ty - u.ry) - DAMPING * u.vy) * dt
      u.rx += u.vx * dt; u.ry += u.vy * dt
      const settled = Math.abs(tx - u.rx) < 0.04 && Math.abs(ty - u.ry) < 0.04 && Math.abs(u.vx) < 0.04 && Math.abs(u.vy) < 0.04
      if (settled) { u.rx = tx; u.ry = ty; u.vx = u.vy = 0 } else moving = true
      if (Math.abs(u.rx) < 0.02 && Math.abs(u.ry) < 0.02) {
        if (u.on) { u.el.style.transform = ''; u.on = false } // at rest: no transform, no extra GPU layer
      } else if (Math.abs(u.rx - u.wx) > 0.03 || Math.abs(u.ry - u.wy) > 0.03 || !u.on) {
        u.el.style.transform = `perspective(520px) rotateX(${u.rx.toFixed(2)}deg) rotateY(${u.ry.toFixed(2)}deg)`
        u.wx = u.rx; u.wy = u.ry; u.on = true
      }
    }
  })
  raf = moving ? requestAnimationFrame(frame) : 0 // loop sleeps when everything is at rest
}

function wake() {
  if (raf || !groups.size) return
  groups.forEach((g) => { if (g.visible) measure(g) })
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

const onMouse = (e: PointerEvent) => { if (e.pointerType !== 'touch') { ptr = { x: e.clientX, y: e.clientY, touch: false }; wake() } }
const onTouch = (e: TouchEvent) => { const t = e.touches[0]; if (t) { ptr = { x: t.clientX, y: t.clientY, touch: true }; wake() } }
const release = () => { ptr = null; wake() }
const onScroll = () => { if (ptr && !ptr.touch) wake() } // text sliding under a still mouse keeps turning toward it
const onOrient = (e: DeviceOrientationEvent) => {
  if (e.gamma == null || e.beta == null) return
  tiltIn = { x: -clamp(e.beta - 45, 30) / 30, y: clamp(e.gamma, 30) / 30 } // 45° ≈ phone held for reading
  if (!ptr) wake()
}
function startOrient() {
  if (orient || typeof DeviceOrientationEvent === 'undefined') return
  const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
  const go = () => { orient = true; window.addEventListener('deviceorientation', onOrient, { passive: true }) }
  if (typeof D.requestPermission === 'function') D.requestPermission().then((r) => { if (r === 'granted') go() }).catch(() => {})
  else go() // Android: works directly. iPhone asks permission after the first tap.
}
const onTouchEnd = () => { release(); startOrient() }
const onResize = () => { groups.forEach((g) => { g.at = 0 }); if (ptr) wake() }

function attach() {
  if (attached) return
  attached = true
  window.addEventListener('pointermove', onMouse, { passive: true })
  window.addEventListener('touchstart', onTouch, { passive: true })
  window.addEventListener('touchmove', onTouch, { passive: true }) // passive: never blocks scrolling
  window.addEventListener('touchend', onTouchEnd, { passive: true })
  window.addEventListener('touchcancel', release, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  window.addEventListener('blur', release)
  document.documentElement.addEventListener('mouseleave', release)
  if (!finePointer()) startOrient()
}
function detach() {
  if (!attached) return
  attached = false
  window.removeEventListener('pointermove', onMouse)
  window.removeEventListener('touchstart', onTouch)
  window.removeEventListener('touchmove', onTouch)
  window.removeEventListener('touchend', onTouchEnd)
  window.removeEventListener('touchcancel', release)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('blur', release)
  window.removeEventListener('deviceorientation', onOrient)
  document.documentElement.removeEventListener('mouseleave', release)
  orient = false
  if (raf) { cancelAnimationFrame(raf); raf = 0 }
}

type TiltTag = 'h1' | 'h2' | 'h3' | 'p' | 'span'

/* mode "letter" = every letter turns (headings, up to 25°) · mode "word" = every word turns (paragraphs, up to 12°) */
export const TiltText = memo(function TiltText({ text, as = 'p', mode = 'word', className = '', delay = 0, max, floor, reach }: {
  text: string; as?: TiltTag; mode?: 'letter' | 'word'; className?: string; delay?: number; max?: number; floor?: number; reach?: number
}) {
  const El = as as ElementType
  const root = useRef<HTMLElement | null>(null)
  const [seen, setSeen] = useState(false)
  const plain = reduced() // reduce motion: calm, still text

  useEffect(() => {
    const el = root.current
    if (!el || plain) return
    const units: Unit[] = Array.from(el.querySelectorAll<HTMLElement>('.tu'))
      .map((e) => ({ el: e, rx: 0, ry: 0, vx: 0, vy: 0, cx: 0, cy: 0, wx: 0, wy: 0, on: false }))
    const letters = mode === 'letter'
    const g: Group = { units, visible: false, at: 0,
      max: max ?? (letters ? 25 : 12), floor: floor ?? (letters ? 0.35 : 0.1), reach: reach ?? (letters ? 380 : 420) }
    const failsafe = setTimeout(() => setSeen(true), 3500) // never leave text hidden
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((es) => {
      for (const e of es) {
        g.visible = e.isIntersecting
        if (e.isIntersecting) { setSeen(true); g.at = 0; if (ptr) wake() }
      }
    }, { rootMargin: '120px 0px', threshold: 0 })
    if (io) io.observe(el); else { g.visible = true; setSeen(true) }
    if (TILT_ON) { groups.add(g); attach() }
    return () => {
      clearTimeout(failsafe); io?.disconnect()
      groups.delete(g)
      if (!groups.size) detach()
    }
  }, [plain, mode, max, floor, reach])

  const clean = text.replace(/\n/g, ' ')
  if (plain) return <El className={className}>{text.split('\n').map((l, i) => <span key={i}>{i > 0 && <>{' '}<br /></>}{l}</span>)}</El>

  let n = 0
  const step = mode === 'letter' ? 45 : 22
  const cap = mode === 'letter' ? 900 : 700
  const unit = (ch: string, k: string) => (
    <span key={k} className="tu" style={{ ['--d' as string]: `${delay + Math.min(n++ * step, cap)}ms` }}>{ch}</span>
  )
  const isHeading = as !== 'p' && as !== 'span'
  return (
    <El ref={root} className={`tt ${seen ? 'tt-in' : ''} ${className}`} {...(isHeading ? { 'aria-label': clean } : {})}>
      {!isHeading && <span className="sr-only">{clean}</span>}
      <span aria-hidden>
        {text.split('\n').map((line, li) => (
          <span key={li}>
            {li > 0 && <br />}
            {line.split(' ').filter(Boolean).map((w, wi, arr) => (
              <span key={wi}>
                {mode === 'letter'
                  ? <span className="inline-block whitespace-nowrap">{w.split('').map((c, ci) => unit(c, `${wi}-${ci}`))}</span>
                  : unit(w, `${wi}`)}
                {wi < arr.length - 1 ? ' ' : ''}
              </span>
            ))}
          </span>
        ))}
      </span>
    </El>
  )
})

/* the big hero headline: same engine, letter mode, entrance starts right away */
export function SplitHeadline({ lines, className = '' }: { lines: string[]; className?: string }) {
  return <TiltText as="h1" mode="letter" text={lines.join('\n')} className={className} delay={150} />
}

/* ───────── Cursor follower: a soft ring that trails the pointer and grows over buttons ───────── */
export function CursorFollower() {
  const ring = useRef<HTMLDivElement>(null)
  const dot = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (reduced() || !finePointer()) return
    const r = ring.current, d = dot.current
    if (!r || !d) return
    let tx = -100, ty = -100, x = -100, y = -100, raf = 0, big = false, shown = false
    const tick = () => {
      x += (tx - x) * 0.17; y += (ty - y) * 0.17
      r.style.transform = `translate3d(${x - 20}px,${y - 20}px,0) scale(${big ? 1.7 : 1})`
      d.style.transform = `translate3d(${tx - 3}px,${ty - 3}px,0)`
      raf = requestAnimationFrame(tick)
    }
    const move = (e: PointerEvent) => {
      tx = e.clientX; ty = e.clientY
      if (!shown) { x = tx; y = ty; shown = true; r.style.opacity = '1'; d.style.opacity = '1' }
    }
    const over = (e: PointerEvent) => {
      const t = e.target as Element | null
      big = !!t?.closest('button, a, textarea, input, label, [data-cursor]')
      r.classList.toggle('is-big', big)
    }
    const out = () => { shown = false; r.style.opacity = '0'; d.style.opacity = '0' }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerover', over, { passive: true })
    document.addEventListener('pointerleave', out)
    raf = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerover', over)
      document.removeEventListener('pointerleave', out)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <>
      <div ref={ring} aria-hidden className="cursor-ring" />
      <div ref={dot} aria-hidden className="cursor-dot" />
    </>
  )
}

/* ───────── Counter: 0 → n with an ease-out, replays whenever n changes ───────── */
export function CountUp({ to, delay = 0, ms = 900 }: { to: number; delay?: number; ms?: number }) {
  const [v, setV] = useState(() => (reduced() ? to : 0))
  useEffect(() => {
    if (reduced()) { setV(to); return }
    let raf = 0
    const t0 = performance.now() + delay
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / ms))
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, delay, ms])
  return <span className="tabular-nums">{v}</span>
}

/* ───────── Reveal: fades up once when scrolled into view (used only for the 3-step sequence) ───────── */
export function Reveal({ children, delay = 0, as: Tag = 'div', className = '', style }: {
  children: ReactNode; delay?: number; as?: 'div' | 'li'; className?: string; style?: CSSProperties
}) {
  const ref = useRef<HTMLElement | null>(null)
  const [on, setOn] = useState(() => reduced() || typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (on) return
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting || e.boundingClientRect.top < 0)) { setOn(true); io.disconnect() }
    }, { threshold: 0.15 })
    io.observe(el)
    const failsafe = setTimeout(() => setOn(true), 4000) // never leave content hidden
    return () => { io.disconnect(); clearTimeout(failsafe) }
  }, [on])
  return (
    <Tag ref={ref as never} className={`rv ${on ? 'rv-in' : ''} ${className}`} style={{ ...style, transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  )
}

/* ───────── Thin progress line along the top edge ───────── */
export function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = bar.current
    if (!el) return
    const on = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      el.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on) }
  }, [])
  return <div ref={bar} aria-hidden className="progress-line" />
}

/* ───────── "Analysing" status that mirrors what the pipeline really does ───────── */
const STEPS = [
  'Reading the client’s words…',
  'Checking every quote against the original…',
  'Flagging vague wording…',
  'Looking for decisions nobody made…',
  'Still working. The free server may be waking up…',
]
export function AnalysingStatus() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, STEPS.length - 1)), 1800)
    return () => clearInterval(t)
  }, [])
  return (
    <p role="status" aria-live="polite" className="analysing-status flex items-center gap-3 text-sm">
      <span aria-hidden className="dots"><i /><i /><i /></span>
      <span key={i} className="status-swap">{STEPS[i]}</span>
    </p>
  )
}
