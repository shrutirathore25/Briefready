export interface VItem {
  id: string
  status: 'confirmed' | 'unclear' | 'missing'
  label: string
  evidence?: string | null
  span?: { start: number; end: number } | null
  source?: string
  confidence?: number
  why?: string | null
}

export interface VCheck { text: string; done: boolean; tbc: boolean }

export interface Version {
  id: string
  at: number
  label: string
  brief: string
  items: VItem[]
  checks?: VCheck[]
}

export const MAX_VERSIONS = 20

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** A slim copy (no questions or priorities), so 20 versions stay inside the browser's storage limit. */
export function makeVersion(label: string, brief: string, items: VItem[], checks: VCheck[] = []): Version {
  return {
    id: uid(),
    at: Date.now(),
    label,
    brief,
    items: items.map((i) => ({
      id: i.id, status: i.status, label: i.label, evidence: i.evidence ?? null,
      span: i.span ?? null, source: i.source, confidence: i.confidence, why: i.why ?? null,
    })),
    checks: checks.map((c) => ({ text: c.text, done: c.done, tbc: c.tbc })),
  }
}

/** Newest first. Saving identical content returns the same list, so a double click makes one version. */
export function addVersion(
  list: Version[] | undefined, label: string, brief: string, items: VItem[], checks: VCheck[] = [],
): Version[] {
  const cur = list ?? []
  const v = makeVersion(label, brief, items, checks)
  const last = cur[0]
  if (last && last.brief === v.brief
    && JSON.stringify(last.items) === JSON.stringify(v.items)
    && JSON.stringify(last.checks ?? []) === JSON.stringify(v.checks)) return cur
  return [v, ...cur].slice(0, MAX_VERSIONS)
}

export interface StatusChange { label: string; from: string; to: string }

/** Items present in both versions whose status changed, e.g. Budget: missing -> confirmed. */
export function statusChanges(a: VItem[], b: VItem[]): StatusChange[] {
  const before = new Map(a.map((i) => [i.id, i]))
  const out: StatusChange[] = []
  for (const i of b) {
    const old = before.get(i.id)
    if (old && old.status !== i.status) out.push({ label: i.label, from: old.status, to: i.status })
  }
  return out
}
