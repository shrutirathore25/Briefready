import { encodeToken, MAX_LINK_CHARS } from './share'

export interface SharePayload {
  v: 1
  title: string
  brief: string
  counts: { confirmed: number; unclear: number; missing: number }
}

/** Read-only link with the brief inside it. Returns null when it would be too long for a link. */
export async function makeShareUrl(p: Omit<SharePayload, 'v'>): Promise<string | null> {
  const token = await encodeToken({ v: 1, ...p } satisfies SharePayload)
  const url = `${window.location.origin}${window.location.pathname}#/share/${token}`
  return url.length > MAX_LINK_CHARS ? null : url
}
