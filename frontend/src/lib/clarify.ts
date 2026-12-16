import { decodeToken, encodeToken, fingerprint } from './share'

export interface ClarifyPayload {
  v: 1
  h: string
  title: string
  original: string
  qs: { id: string; q: string }[]
}

interface ReplyPayload {
  v: 1
  h: string
  a: Record<string, string>
}

export interface BaseItem {
  id: string
  status: 'confirmed' | 'unclear' | 'missing'
  label: string
  evidence?: string | null
  span?: { start: number; end: number } | null
  why?: string | null
  question?: string | null
  confidence?: number
  source?: string
}

const NON_ANSWER = /^(?:i\s*)?(?:don'?t know|do not know|not sure|no idea|idk|later|skip|n\/?a|\?+|-+|\.+)$/i

export const MAX_QUESTIONS = 12
export const MAX_ANSWER = 500

/** The questions the client will see: one per Unclear or Missing item. */
export function questionsFor<T extends BaseItem>(items: T[]) {
  return items
    .filter((i) => i.status !== 'confirmed')
    .slice(0, MAX_QUESTIONS)
    .map((i) => ({ id: i.id, q: (i.question || '').trim() || `Could you clarify: ${i.label}?` }))
}

export async function makeClarifyToken(original: string, title: string, items: BaseItem[]): Promise<string> {
  const payload: ClarifyPayload = { v: 1, h: fingerprint(original), title: title.slice(0, 80), original, qs: questionsFor(items) }
  return encodeToken(payload)
}

export async function makeReplyCode(original: string, answers: Record<string, string>): Promise<string> {
  const a: Record<string, string> = {}
  for (const [k, v] of Object.entries(answers)) {
    const t = v.trim().slice(0, MAX_ANSWER)
    if (t) a[k] = t
  }
  return encodeToken({ v: 1, h: fingerprint(original), a } satisfies ReplyPayload)
}

export type ApplyResult<T> =
  | { ok: true; items: T[]; upgraded: T[]; skipped: number }
  | { ok: false; error: string }

/** Turns answered Unclear/Missing items into Confirmed. The client's own answer becomes the evidence. */
export async function applyReply<T extends BaseItem>(code: string, original: string, items: T[]): Promise<ApplyResult<T>> {
  const d = await decodeToken<ReplyPayload>(code)
  if (!d || d.v !== 1 || !d.a || typeof d.a !== 'object') {
    return { ok: false, error: 'That reply code could not be read. Ask the client to copy it again.' }
  }
  if (d.h !== fingerprint(original)) {
    return { ok: false, error: 'This reply belongs to a different brief. Open the brief it was sent for, then paste it again.' }
  }
  const upgraded: T[] = []
  let skipped = 0
  const next = items.map((it) => {
    const ans = typeof d.a[it.id] === 'string' ? d.a[it.id].trim() : ''
    const fromClient = it.source === 'client_answer'
    if (!ans || NON_ANSWER.test(ans) || (it.status === 'confirmed' && !fromClient)) {
      if (ans) skipped++
      return it
    }
    if (fromClient && it.evidence === ans) return it
    const base = fromClient && it.evidence && it.label.endsWith(': ' + it.evidence)
      ? it.label.slice(0, -(it.evidence.length + 2))
      : it.label
    const done = {
      ...it,
      status: 'confirmed' as const,
      label: base,
      evidence: ans,
      span: null,
      source: 'client_answer',
      confidence: 95,
      why: fromClient ? 'Updated by the client' : `Clarified by the client (was ${it.status})`,
    }
    upgraded.push(done)
    return done
  })
  return { ok: true, items: next, upgraded, skipped }
}

/** Adds the client's answers to the end of the brief text, without touching the user's own edits. */
export function appendClarified(brief: string, upgraded: BaseItem[]): string {
  if (upgraded.length === 0) return brief
  const lines = upgraded.map((i) => `- ${i.label} _(client answered: "${i.evidence}")_`)
  return brief.trimEnd() + '\n\n## Clarified by the client\n' + lines.join('\n') + '\n'
}